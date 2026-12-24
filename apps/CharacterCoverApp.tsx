import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowsClockwise,
  BookOpenText,
  CaretDown,
  CaretUp,
  Gear,
  MicrophoneStage,
  MusicNotes,
  PaperPlaneTilt,
  Pause,
  Play,
  Sparkle,
  Trash,
  UploadSimple,
  X,
} from '@phosphor-icons/react';
import BackButton from '../components/os/BackButton';
import TokenImg from '../components/os/TokenImg';
import { useMusic, useMusicProgress, musicApi } from '../context/MusicContext';
import { useOS } from '../context/OSContext';
import { AppID } from '../types';
import { DB } from '../utils/db';
import { shareOrDownloadBlob } from '../utils/shareExport';
import { readAudioDuration } from '../features/characterCover/audioUtils';
import {
  MAX_REFERENCE_SECONDS,
  POLL_ATTEMPTS,
  POLL_INTERVAL_MS,
  RESUME_WINDOW_MS,
} from '../features/characterCover/constants';
import {
  describeHaimianFailure,
  downloadHaimianSong,
  formatHaimianError,
  getHaimianTask,
  importHaimianSongByLink,
  importHaimianSongByVid,
  isTransientNetworkError,
  readHaimianSourceVid,
  readHaimianTaskLyrics,
  readHaimianTaskPayload,
  submitHaimianCover,
  submitHaimianOriginal,
  uploadHaimianAudio,
  type HaimianSong,
} from '../features/characterCover/haimianClient';
import {
  buildCharacterVocalMood,
  buildHaimianCoverPrompt,
  buildHaimianOriginalPrompt,
  cleanHaimianLyrics,
  DEFAULT_HAIMIAN_STYLE,
  extractHaimianReferenceItem,
  HAIMIAN_ORIGINAL_STYLES,
  HAIMIAN_PITCH_SHIFTS,
  HAIMIAN_SINGING_STYLES,
  normalizeLyricSectionTags,
} from '../features/characterCover/lyrics';
import SetupGuidePanel from '../features/characterCover/SetupGuidePanel';
import {
  extractNeteaseSongIdFromText,
  parseNeteaseShareHint,
  pickBestNeteaseCandidate,
} from '../features/characterCover/neteaseLink';
import {
  buildCoverShareCardPayload,
  buildCoverWorkSong,
  clearPendingCoverJob,
  deleteCoverWork,
  extractLyricsFromSongSheet,
  listCoverWorks,
  loadCoverConfig,
  loadCoverPrefs,
  loadPendingCoverJob,
  loadVoiceBindings,
  readCoverWorkFile,
  removeVoiceBinding,
  saveCoverConfig,
  saveCoverPrefs,
  saveCoverWork,
  savePendingCoverJob,
  saveVoiceBinding,
  type CoverConfig,
  type CoverWork,
  type PendingCoverJob,
  type VoiceBinding,
} from '../features/characterCover/store';
import VoiceBindingModal from '../features/characterCover/VoiceBindingModal';

type Tab = 'cover' | 'original' | 'library';
type SongSource = 'search' | 'link' | 'file';
type OriginalVoice = 'unknown' | 'female' | 'male';

interface SearchResultItem {
  id: number;
  name: string;
  artists: string;
  durationMs: number;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function formatDuration(sec: number): string {
  if (!sec || !Number.isFinite(sec)) return '';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatDate(ms: number): string {
  if (!ms) return '';
  const d = new Date(ms);
  return `${d.getMonth() + 1}月${d.getDate()}日 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function formatSize(bytes: number): string {
  if (!bytes) return '';
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

const SECTION_CHIPS = ['[verse]', '[chorus]', '[bridge]', '[outro]'] as const;

const CharacterCoverApp: React.FC = () => {
  const { closeApp, openApp, setActiveCharacterId, characters, activeCharacterId, apiConfig, songs, addToast } = useOS();
  const { cfg: musicCfg, current: playingSong, playing, duration, playSong, togglePlay, seek, playbackRate, setPlaybackRate } = useMusic();
  const { progress } = useMusicProgress();

  // 基础状态
  const [tab, setTab] = useState<Tab>('cover');
  const [selectedCharId, setSelectedCharId] = useState<string>(
    () => activeCharacterId || characters[0]?.id || '',
  );
  const [config, setConfig] = useState<CoverConfig>(() => loadCoverConfig());
  const [bindings, setBindings] = useState<Record<string, VoiceBinding>>(() => loadVoiceBindings());
  const [works, setWorks] = useState<CoverWork[]>([]);
  const [showSetup, setShowSetup] = useState(false);
  const [showVoiceModal, setShowVoiceModal] = useState(false);

  // 翻唱状态
  const [songSource, setSongSource] = useState<SongSource>('search');
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchResultItem[]>([]);
  const [linkInput, setLinkInput] = useState('');
  const [importing, setImporting] = useState(false);
  const [importingId, setImportingId] = useState<number | null>(null);
  const [refSong, setRefSong] = useState<HaimianSong | null>(null);
  const [coverTitle, setCoverTitle] = useState('');
  const [coverLyrics, setCoverLyrics] = useState('');
  const [coverLrc, setCoverLrc] = useState('');
  const [coverAnchors, setCoverAnchors] = useState<string[]>([]);
  const [coverNote, setCoverNote] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [manualReceipt, setManualReceipt] = useState('');

  // 唱法偏好
  const initialPrefs = useMemo(() => loadCoverPrefs(), []);
  const [styleId, setStyleId] = useState(initialPrefs.styleId);
  const [styleText, setStyleText] = useState(initialPrefs.styleText);
  const [pitchShift, setPitchShift] = useState(initialPrefs.pitchShift);
  const [originalVoice, setOriginalVoice] = useState<OriginalVoice>(initialPrefs.originalVoice);

  // 原创演唱状态
  const [origTitle, setOrigTitle] = useState('');
  const [origLyrics, setOrigLyrics] = useState('');
  const [origStyleId, setOrigStyleId] = useState(HAIMIAN_ORIGINAL_STYLES[0].id);
  const [origStyleText, setOrigStyleText] = useState(HAIMIAN_ORIGINAL_STYLES[0].text);
  const [showSongImportModal, setShowSongImportModal] = useState(false);

  // 生成任务状态
  const [singing, setSinging] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [pendingJob, setPendingJob] = useState<PendingCoverJob | null>(null);

  // 作品库操作状态
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [sharingWork, setSharingWork] = useState<CoverWork | null>(null);
  const [shareTargetCharId, setShareTargetCharId] = useState<string>('');
  const [shareNote, setShareNote] = useState('');
  const [sendingShare, setSendingShare] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const configRef = useRef(config);
  configRef.current = config;

  const selectedChar = useMemo(
    () => characters.find((c) => c.id === selectedCharId) || characters[0] || null,
    [characters, selectedCharId],
  );
  const currentBinding = selectedChar ? bindings[selectedChar.id] : undefined;
  const endpointReady = Boolean(config.workerUrl.trim() && config.cookie.trim());

  useEffect(() => {
    if (!selectedCharId && characters[0]?.id) setSelectedCharId(characters[0].id);
  }, [characters, selectedCharId]);

  useEffect(() => {
    saveCoverPrefs({ styleId, styleText, pitchShift, originalVoice });
  }, [styleId, styleText, pitchShift, originalVoice]);

  const reloadWorks = useCallback(async () => {
    try {
      const list = await listCoverWorks();
      setWorks(list);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void reloadWorks();
  }, [reloadWorks]);

  const handlePlayWork = useCallback(
    async (work: CoverWork) => {
      if (playingSong?.coverWorkId === work.id) {
        togglePlay();
        return;
      }
      const songObj = buildCoverWorkSong(work);
      await playSong(songObj, { replaceQueue: [songObj], startIdx: 0 });
    },
    [playSong, playingSong, togglePlay],
  );

  // ── 轮询与取成品（翻唱 / 原创共用） ──

  const waitForSong = useCallback(async (taskId: string, expectedSourceVid: string) => {
    for (let attempt = 0; attempt < POLL_ATTEMPTS; attempt += 1) {
      await delay(POLL_INTERVAL_MS);
      const task = await getHaimianTask(configRef.current, taskId);
      const payload = readHaimianTaskPayload(task);
      const vid = typeof payload.vid === 'string' ? payload.vid : '';
      const progress = Number(payload.progress ?? 0);
      const taskStatus = Number(task.status);
      if (taskStatus === 3 || (vid && progress >= 100)) {
        if (!vid) throw new Error(describeHaimianFailure(payload));
        const actualSourceVid = readHaimianSourceVid(task);
        if (expectedSourceVid && actualSourceVid && actualSourceVid !== expectedSourceVid) {
          throw new Error('海绵这次用的参考歌曲和你选的不一致，成品没有保存，请重新选歌再试。');
        }
        return { vid, lyrics: readHaimianTaskLyrics(task) || undefined };
      }
      if (taskStatus === 4 || taskStatus === 5) throw new Error(describeHaimianFailure(payload));
      setStatusText(`海绵正在生成… ${progress ? `${progress}%` : '处理中'}（通常 1～5 分钟，切走也会记住进度）`);
    }
    throw new Error('等了较久海绵还没唱完，成品稍后会出现在你的海绵账号「我的作品」里。');
  }, []);

  const finishJob = useCallback(
    async (job: PendingCoverJob) => {
      let keepPending = false;
      setSinging(true);
      try {
        setStatusText('已提交给海绵，正在生成中（通常 1～5 分钟）…');
        const { vid, lyrics: returnedLyrics } = await waitForSong(job.taskId, job.expectedSourceVid);
        setStatusText('唱好啦，正在下载成品到本机…');
        const { audio, url } = await downloadHaimianSong(configRef.current, vid);
        const durationSec = await readAudioDuration(audio).catch(() => 0);
        const saved = await saveCoverWork(
          {
            kind: job.kind,
            title: job.title,
            characterId: job.characterId,
            characterName: job.characterName,
            note: job.note,
            lyrics: returnedLyrics || job.lyrics,
            durationSec: durationSec || undefined,
          },
          audio,
          url,
        );
        await reloadWorks();
        setPendingJob(null);
        clearPendingCoverJob();
        setStatusText(`《${saved.title}》已唱好并保存到「作品库」！`);
        addToast(`${job.characterName} 唱好《${saved.title}》啦！`, 'success');
        setTab('library');
        void handlePlayWork(saved);
      } catch (err) {
        keepPending = isTransientNetworkError(err);
        const msg = formatHaimianError(err);
        setStatusText(
          keepPending
            ? `${msg} 任务还在海绵那边，30 分钟内可点上方「继续等上次成品」取回。`
            : msg,
        );
        addToast(msg, 'error');
      } finally {
        if (!keepPending) {
          clearPendingCoverJob();
          setPendingJob(null);
        }
        setSinging(false);
      }
    },
    [addToast, handlePlayWork, reloadWorks, waitForSong],
  );

  // 打开页面时自动恢复 30 分钟内的待取任务
  const resumedOnceRef = useRef(false);
  useEffect(() => {
    if (resumedOnceRef.current) return;
    resumedOnceRef.current = true;
    const saved = loadPendingCoverJob();
    if (!saved) return;
    if (Date.now() - saved.submittedAt < RESUME_WINDOW_MS) {
      setPendingJob(saved);
      if (configRef.current.workerUrl.trim() && configRef.current.cookie.trim()) {
        setStatusText(`检测到未取回的《${saved.title}》，正在自动续接…`);
        void finishJob(saved);
      }
    } else {
      clearPendingCoverJob();
    }
  }, [finishJob]);

  // ── 选歌流程 ──

  const applyImportedSong = (next: HaimianSong, rawLrc: string, lyricError?: string) => {
    const cleaned = cleanHaimianLyrics(rawLrc, { durationSec: next.durationSec });
    setRefSong(next);
    setCoverTitle(next.title || '角色翻唱');
    setCoverLyrics(cleaned.lyrics);
    setCoverLrc(/\[\d{1,3}:\d{1,2}/.test(rawLrc) ? rawLrc : '');
    setCoverAnchors(cleaned.anchors);
    const notes = [...cleaned.warnings];
    notes.unshift(
      cleaned.timedLineCount
        ? `已导入《${next.title || '歌曲'}》，并自动填好 ${cleaned.timedLineCount} 句带定位锚点的歌词。`
        : lyricError
          ? `已导入《${next.title || '歌曲'}》，但自动拉取网易云歌词失败（${lyricError}），可手动粘贴歌词。`
          : `已导入《${next.title || '歌曲'}》，网易云暂未匹配到带时间歌词，请手动粘贴歌词。`,
    );
    if (next.durationSec > MAX_REFERENCE_SECONDS) {
      notes.push('这首歌超过 5 分钟，海绵容易改成重新作曲，建议换短一点的版本。');
    } else if (next.durationSec > 0 && next.durationSec < 45) {
      notes.push(`参考音频仅 ${Math.round(next.durationSec)} 秒，可能是试听片段，建议换完整版。`);
    }
    setCoverNote(notes.join(' '));
  };

  const handleSearchNetease = async () => {
    const kw = searchQuery.trim();
    if (!kw || searching) return;
    setSearching(true);
    try {
      const raw = await musicApi.search(musicCfg, kw, 0);
      const list = (raw?.result?.songs || []).slice(0, 15);
      const mapped: SearchResultItem[] = list.map((s: any) => ({
        id: Number(s.id),
        name: String(s.name || '未命名'),
        artists: Array.isArray(s.ar || s.artists)
          ? (s.ar || s.artists).map((a: any) => a?.name).filter(Boolean).join(' / ')
          : '',
        durationMs: Number(s.dt || s.duration || 0),
      }));
      setSearchResults(mapped);
      if (!mapped.length) addToast('没搜到相关歌曲，换个关键词试试', 'info');
    } catch (err: any) {
      addToast(`搜索网易云失败：${err?.message || '请检查音乐代理设置'}`, 'error');
    } finally {
      setSearching(false);
    }
  };

  const handlePickNeteaseSong = async (item: SearchResultItem) => {
    if (importing) return;
    if (!endpointReady) {
      setShowSetup(true);
      addToast('请先在「设置与指引」填好 Worker 网址和海绵 Cookie', 'info');
      return;
    }
    setImporting(true);
    setImportingId(item.id);
    setCoverNote(`正在把《${item.name}》导入海绵…`);
    try {
      let lyricError = '';
      const [imported, lyricRaw] = await Promise.all([
        importHaimianSongByLink(config, `https://music.163.com/song?id=${item.id}`),
        musicApi.lyric(musicCfg, item.id).catch((e: any) => {
          lyricError = e?.message || '网络请求失败';
          return null;
        }),
      ]);
      const lrcText = String(lyricRaw?.lrc?.lyric || '');
      applyImportedSong(
        {
          ...imported,
          title: item.name,
          artist: item.artists,
          durationSec: imported.durationSec || item.durationMs / 1000,
        },
        lrcText,
        lyricError,
      );
      addToast(`已导入《${item.name}》`, 'success');
    } catch (err) {
      const msg = formatHaimianError(err);
      setCoverNote(`导入失败：${msg}（VIP 曲目建议换免费版本或改传本地音频）`);
      addToast(msg, 'error');
    } finally {
      setImporting(false);
      setImportingId(null);
    }
  };

  const handleImportLink = async () => {
    if (!linkInput.trim() || importing) return;
    if (!endpointReady) {
      setShowSetup(true);
      return;
    }
    setImporting(true);
    setCoverNote('正在通过链接导入歌曲到海绵…');
    try {
      const rawText = linkInput.trim();
      const imported = await importHaimianSongByLink(config, rawText);
      const hint = parseNeteaseShareHint(rawText);
      const resolvedTitle = imported.title || hint.title;
      let resolvedArtist = imported.artist || hint.artist;
      let lrcText = '';
      let lyricError = '';

      let songId = extractNeteaseSongIdFromText(rawText);
      // 手机网易云分享出来的多是 163cn.tv 短链（链接里没有数字 ID），用歌名+歌手自动反查网易云拿歌词
      if (!songId && resolvedTitle) {
        setCoverNote(`已导入《${resolvedTitle}》，正在自动匹配网易云歌词…`);
        try {
          const searchKw = [resolvedTitle, resolvedArtist].filter(Boolean).join(' ');
          const searchRaw = await musicApi.search(musicCfg, searchKw, 0);
          const candidates: SearchResultItem[] = (searchRaw?.result?.songs || []).slice(0, 8).map((s: any) => ({
            id: Number(s.id),
            name: String(s.name || ''),
            artists: Array.isArray(s.ar || s.artists)
              ? (s.ar || s.artists).map((a: any) => a?.name).filter(Boolean).join(' / ')
              : '',
            durationMs: Number(s.dt || s.duration || 0),
          }));
          const best = pickBestNeteaseCandidate(candidates, {
            title: resolvedTitle,
            artist: resolvedArtist,
            durationSec: imported.durationSec,
          });
          if (best) {
            songId = best.id;
            if (!resolvedArtist && best.artists) resolvedArtist = best.artists;
          }
        } catch (e: any) {
          lyricError = e?.message || '网易云搜索失败';
        }
      }

      if (songId) {
        try {
          const lyricRaw = await musicApi.lyric(musicCfg, songId);
          lrcText = String(lyricRaw?.lrc?.lyric || '');
        } catch (e: any) {
          lyricError = e?.message || '歌词接口请求失败';
        }
      }

      applyImportedSong(
        { ...imported, title: resolvedTitle || imported.title, artist: resolvedArtist || imported.artist },
        lrcText,
        lyricError,
      );
      addToast('链接导入成功', 'success');
    } catch (err) {
      const msg = formatHaimianError(err);
      setCoverNote(`导入失败：${msg}`);
      addToast(msg, 'error');
    } finally {
      setImporting(false);
    }
  };

  const handleUploadLocalRef = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!endpointReady) {
      setShowSetup(true);
      return;
    }
    setImporting(true);
    try {
      const dur = await readAudioDuration(file);
      if (dur > MAX_REFERENCE_SECONDS) {
        throw new Error(`这首音频长 ${formatDuration(dur)}，超过 5 分钟上限，请换短一点的音频。`);
      }
      setCoverNote(`正在上传《${file.name}》到海绵（请保持页面打开）…`);
      const { vid } = await uploadHaimianAudio(config, file);
      const baseTitle = file.name.replace(/\.[^.]+$/, '') || '本地参考歌曲';
      setCoverNote('上传成功，正在向海绵登记为参考歌曲…');
      const imported = await importHaimianSongByVid(config, vid, baseTitle);
      applyImportedSong({ ...imported, title: imported.title || baseTitle, durationSec: imported.durationSec || dur }, '');
      addToast('本地歌曲已登记为参考原曲', 'success');
    } catch (err) {
      const msg = formatHaimianError(err);
      setCoverNote(`本地导入失败：${msg}`);
      addToast(msg, 'error');
    } finally {
      setImporting(false);
    }
  };

  const handleApplyManualReceipt = () => {
    try {
      const ref = extractHaimianReferenceItem(manualReceipt);
      setRefSong({
        itemId: ref.itemId,
        vid: ref.vid,
        durationSec: Number(ref.duration) || 0,
        title: coverTitle || '手工参考歌曲',
      });
      setCoverNote(`已手工填入参考歌曲 item_id=${ref.itemId}`);
      addToast('手工参考信息已生效', 'success');
    } catch (err) {
      addToast(err instanceof Error ? err.message : '解析失败', 'error');
    }
  };

  // ── 提交翻唱 / 提交原创 ──

  const handleSubmitCover = async () => {
    if (singing) return;
    if (!endpointReady) {
      setShowSetup(true);
      addToast('请先配置 Worker 网址和海绵 Cookie', 'info');
      return;
    }
    if (!selectedChar) {
      addToast('请先选择一个角色', 'error');
      return;
    }
    if (!currentBinding?.voiceId) {
      setShowVoiceModal(true);
      addToast(`请先给「${selectedChar.name}」配置唱腔`, 'info');
      return;
    }
    if (!refSong?.itemId) {
      addToast('请先选一首参考原曲', 'info');
      return;
    }
    if (refSong.durationSec > MAX_REFERENCE_SECONDS) {
      addToast('参考歌曲超过 5 分钟，请换短一点的版本', 'error');
      return;
    }
    const cleaned = cleanHaimianLyrics(coverLyrics, { durationSec: refSong.durationSec });
    const finalLyrics = cleaned.lyrics.trim();
    if (!finalLyrics) {
      addToast('请先填好歌词再提交翻唱', 'info');
      return;
    }
    const finalAnchors = cleaned.anchors.length ? cleaned.anchors : coverAnchors;
    const prompt = buildHaimianCoverPrompt({
      styleText: styleText || DEFAULT_HAIMIAN_STYLE,
      moodText: buildCharacterVocalMood(selectedChar),
      pitchShift,
      originalVoice,
      anchors: finalAnchors,
    });
    const title = coverTitle.trim() || refSong.title || '角色翻唱';
    const note = refSong.artist ? `原唱：${refSong.artist}` : '';

    setSinging(true);
    setStatusText('正在提交翻唱任务给海绵…');
    try {
      const taskId = await submitHaimianCover(config, {
        voiceId: currentBinding.voiceId,
        itemId: refSong.itemId,
        referenceVid: refSong.vid || undefined,
        duration: refSong.durationSec || undefined,
        title,
        lyrics: finalLyrics,
        prompt,
      });
      const job: PendingCoverJob = {
        taskId,
        kind: 'cover',
        title,
        note,
        characterId: selectedChar.id,
        characterName: selectedChar.name,
        expectedSourceVid: refSong.vid || '',
        lyrics: coverLrc || finalLyrics,
        submittedAt: Date.now(),
      };
      savePendingCoverJob(job);
      setPendingJob(job);
      await finishJob(job);
    } catch (err) {
      const msg = formatHaimianError(err);
      setStatusText(msg);
      addToast(msg, 'error');
      setSinging(false);
    }
  };

  const handleSubmitOriginal = async () => {
    if (singing) return;
    if (!endpointReady) {
      setShowSetup(true);
      addToast('请先配置 Worker 网址和海绵 Cookie', 'info');
      return;
    }
    if (!selectedChar) {
      addToast('请先选择一个角色', 'error');
      return;
    }
    if (!currentBinding?.voiceId) {
      setShowVoiceModal(true);
      addToast(`请先给「${selectedChar.name}」配置唱腔`, 'info');
      return;
    }
    const normalized = normalizeLyricSectionTags(origLyrics);
    if (!normalized) {
      addToast('请先输入歌词，或点「从写歌 App 导入」', 'info');
      return;
    }
    const title = origTitle.trim() || `${selectedChar.name}的原创歌`;
    const prompt = buildHaimianOriginalPrompt({
      styleText: origStyleText,
      moodText: buildCharacterVocalMood(selectedChar),
    });

    setSinging(true);
    setStatusText('正在提交原创演唱任务给海绵…');
    try {
      const taskId = await submitHaimianOriginal(config, {
        voiceId: currentBinding.voiceId,
        title,
        lyrics: normalized,
        prompt,
      });
      const job: PendingCoverJob = {
        taskId,
        kind: 'original',
        title,
        note: '原创演唱',
        characterId: selectedChar.id,
        characterName: selectedChar.name,
        expectedSourceVid: '',
        lyrics: normalized,
        submittedAt: Date.now(),
      };
      savePendingCoverJob(job);
      setPendingJob(job);
      await finishJob(job);
    } catch (err) {
      const msg = formatHaimianError(err);
      setStatusText(msg);
      addToast(msg, 'error');
      setSinging(false);
    }
  };

  // ── 作品库操作：导出、转发、删除 ──

  const handleExportWork = async (work: CoverWork) => {
    try {
      const blob = await readCoverWorkFile(work.id);
      if (!blob) {
        addToast('音频文件找不到了', 'error');
        return;
      }
      const safeName = `${work.characterName}-${work.title}`.replace(/[\\/:*?"<>|]+/g, '_').slice(0, 80);
      const ext = work.extension.startsWith('.') ? work.extension : `.${work.extension || 'm4a'}`;
      const res = await shareOrDownloadBlob({
        blob,
        fileName: `${safeName}${ext}`,
        shareTitle: `${work.characterName} - ${work.title}`,
      });
      if (res === 'cancelled') return;
      addToast(res === 'shared' ? '已调起保存/分享' : '已保存到下载目录', 'success');
    } catch {
      addToast('导出失败', 'error');
    }
  };

  const handleDeleteWork = async (work: CoverWork) => {
    if (confirmDeleteId !== work.id) {
      setConfirmDeleteId(work.id);
      return;
    }
    await deleteCoverWork(work.id);
    setConfirmDeleteId(null);
    await reloadWorks();
    addToast(`已删除《${work.title}》`, 'info');
  };

  const handleOpenShare = (work: CoverWork) => {
    setSharingWork(work);
    setShareTargetCharId(work.characterId || selectedChar?.id || characters[0]?.id || '');
    setShareNote('');
  };

  const handleConfirmShare = async () => {
    if (!sharingWork || !shareTargetCharId || sendingShare) return;
    const targetChar = characters.find((c) => c.id === shareTargetCharId);
    if (!targetChar) return;
    setSendingShare(true);
    try {
      const payload = buildCoverShareCardPayload(sharingWork, shareNote);
      await DB.saveMessage({
        charId: targetChar.id,
        role: 'user',
        type: payload.type,
        content: payload.content,
        metadata: payload.metadata,
      });
      addToast(`已转发给 ${targetChar.name}`, 'success');
      setSharingWork(null);
      setShareNote('');
      setActiveCharacterId(targetChar.id);
      openApp(AppID.Chat);
    } catch {
      addToast('转发失败，请稍后重试', 'error');
    } finally {
      setSendingShare(false);
    }
  };

  return (
    <div className="h-full w-full flex flex-col bg-[#faf7fb] text-[#2f2538] overflow-hidden select-none">
      {/* 顶部栏 */}
      <header className="shrink-0 px-4 pt-[max(12px,env(safe-area-inset-top))] pb-2.5 bg-white/90 backdrop-blur-md border-b border-[#ece3f1]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 min-w-0">
            <BackButton onClick={closeApp} className="text-[#4a3959]" />
            <div className="min-w-0">
              <h1 className="text-[17px] font-bold tracking-tight text-[#2f2538] truncate">翻唱室</h1>
              <p className="text-[11px] text-[#837294] truncate">用 TA 的声音唱真实歌曲与原创</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowSetup(true)}
            className="relative shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#f4ecf9] text-[#5e3d79] text-[12px] font-semibold active:scale-95"
          >
            <Gear size={15} />
            设置与指引
            {!endpointReady && (
              <span className="w-2 h-2 rounded-full bg-[#e25777]" title="尚未完成配置" />
            )}
          </button>
        </div>

        {/* 三标签导航 */}
        <div className="grid grid-cols-3 gap-1.5 mt-3 p-1 rounded-2xl bg-[#f3ecf7]">
          {(
            [
              ['cover', 'TA 翻唱'],
              ['original', '原创演唱'],
              ['library', `作品库${works.length ? ` (${works.length})` : ''}`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`py-2 rounded-xl text-[12px] font-semibold transition-all ${
                tab === id
                  ? 'bg-white text-[#5d3b79] shadow-sm'
                  : 'text-[#7e6d8f] hover:text-[#4c3a5e]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      {/* 内容滚动区 */}
      <main className="flex-1 overflow-y-auto px-4 py-3.5 space-y-3.5 pb-[max(24px,env(safe-area-inset-bottom))]">
        {/* 未配置引导卡片 */}
        {!endpointReady && (
          <div className="rounded-2xl bg-gradient-to-r from-[#fff3f7] to-[#f4eeff] border border-[#ebd8f2] p-3.5 flex items-center justify-between gap-3">
            <div className="text-[12px] text-[#533c69] leading-relaxed">
              <div className="font-bold">首次使用只需 3 分钟配好转发</div>
              <div className="text-[11px] text-[#7a6490] mt-0.5">
                内置了一键复制 Worker 代码和分步图文指引，照着点就能通。
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowSetup(true)}
              className="shrink-0 px-3.5 py-2 rounded-xl bg-[#8d61b0] text-white text-[12px] font-semibold active:scale-95"
            >
              打开指引
            </button>
          </div>
        )}

        {/* 待取任务横幅 */}
        {pendingJob && !singing && (
          <div className="rounded-2xl bg-[#f5eefc] border border-[#dec9f0] p-3 flex items-center justify-between gap-2 text-[12px]">
            <div className="min-w-0">
              <div className="font-semibold text-[#4e3369] truncate">上次《{pendingJob.title}》还没取回</div>
              <div className="text-[11px] text-[#7b6296]">任务还在海绵那边，可直接继续等成品</div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => void finishJob(pendingJob)}
                className="px-3 py-1.5 rounded-xl bg-[#8d61b0] text-white text-[11px] font-semibold"
              >
                继续等
              </button>
              <button
                type="button"
                onClick={() => {
                  clearPendingCoverJob();
                  setPendingJob(null);
                }}
                className="p-1.5 rounded-xl text-[#837096] hover:bg-white"
                title="放弃记录"
              >
                <X size={14} />
              </button>
            </div>
          </div>
        )}

        {/* 角色 + 唱腔条（翻唱和原创共用） */}
        {tab !== 'library' && (
          <section className="rounded-2xl bg-white border border-[#eadff0] p-3.5 space-y-2.5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-bold text-[#49375a]">1. 选择演唱角色与唱腔</span>
              {selectedChar && (
                <button
                  type="button"
                  onClick={() => setShowVoiceModal(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#f4ecf9] text-[#6a448b] text-[11px] font-semibold"
                >
                  <MicrophoneStage size={13} />
                  {currentBinding ? '更换唱腔' : '配置唱腔'}
                </button>
              )}
            </div>

            {characters.length === 0 ? (
              <div className="text-[12px] text-[#8a7a9a]">还没有创建角色，请先去创建角色。</div>
            ) : (
              <>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {characters.map((ch) => {
                    const active = ch.id === selectedChar?.id;
                    const bound = Boolean(bindings[ch.id]?.voiceId);
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => setSelectedCharId(ch.id)}
                        className={`shrink-0 flex items-center gap-2 pl-1.5 pr-3 py-1.5 rounded-full border text-[12px] transition-all ${
                          active
                            ? 'bg-[#8d61b0] border-[#8d61b0] text-white font-semibold'
                            : 'bg-[#fcfafd] border-[#e6dae9] text-[#4c3c5c]'
                        }`}
                      >
                        <div className="w-6 h-6 rounded-full overflow-hidden bg-[#eadff2] shrink-0">
                          {ch.avatar && (
                            <TokenImg value={ch.avatar} alt="" className="w-full h-full object-cover" />
                          )}
                        </div>
                        <span className="max-w-[84px] truncate">{ch.name}</span>
                        {bound && (
                          <span
                            className={`w-2 h-2 rounded-full ${active ? 'bg-[#a9f0be]' : 'bg-[#57a76f]'}`}
                            title="已绑定海绵唱腔"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>

                {selectedChar && (
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-[#faf6fc] px-3 py-2 text-[11px]">
                    {currentBinding ? (
                      <span className="text-[#347247] font-medium truncate">
                        已绑定唱腔：{currentBinding.title || selectedChar.name}（ID {currentBinding.voiceId}）
                      </span>
                    ) : (
                      <span className="text-[#9b6127]">
                        「{selectedChar.name}」还没绑定海绵唱腔，点右上角「配置唱腔」可一键克隆
                      </span>
                    )}
                  </div>
                )}
              </>
            )}
          </section>
        )}

        {/* ==================== Tab 1：TA 翻唱 ==================== */}
        {tab === 'cover' && (
          <>
            {/* 选歌区 */}
            <section className="rounded-2xl bg-white border border-[#eadff0] p-3.5 space-y-3 shadow-sm">
              <div className="text-[12px] font-bold text-[#49375a]">2. 选一首原曲（5 分钟以内带人声）</div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    ['search', '搜网易云'],
                    ['link', '贴链接'],
                    ['file', '本地音频'],
                  ] as const
                ).map(([src, label]) => (
                  <button
                    key={src}
                    type="button"
                    onClick={() => setSongSource(src)}
                    className={`py-2 rounded-xl border text-[12px] font-medium ${
                      songSource === src
                        ? 'bg-[#f4ecf9] border-[#c4a6dd] text-[#5e3c7b] font-semibold'
                        : 'bg-[#fcfafd] border-[#eae0f0] text-[#746484]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {songSource === 'search' && (
                <div className="space-y-2">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void handleSearchNetease();
                      }}
                      placeholder="输入歌名或歌手搜网易云…"
                      className="flex-1 rounded-xl border border-[#e3d7ea] bg-[#fcfafd] px-3 py-2 text-[13px] text-[#2f2538] placeholder:text-[#a89ab5]"
                    />
                    <button
                      type="button"
                      onClick={handleSearchNetease}
                      disabled={searching}
                      className="shrink-0 px-4 py-2 rounded-xl bg-[#8d61b0] text-white text-[12px] font-semibold disabled:opacity-60"
                    >
                      {searching ? '搜索中' : '搜索'}
                    </button>
                  </div>
                  {searchResults.length > 0 && (
                    <div className="max-h-52 overflow-y-auto space-y-1.5">
                      {searchResults.map((item) => {
                        const busy = importing && importingId === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            disabled={importing}
                            onClick={() => void handlePickNeteaseSong(item)}
                            className="w-full text-left flex items-center gap-2 rounded-xl border border-[#eee5f4] bg-[#fcfafd] hover:bg-[#f6effb] px-3 py-2 disabled:opacity-60"
                          >
                            <div className="flex-1 min-w-0">
                              <div className="text-[12px] font-semibold text-[#3a2c48] truncate">{item.name}</div>
                              <div className="text-[10px] text-[#8a7a9a] truncate">{item.artists}</div>
                            </div>
                            <span className="shrink-0 text-[11px] text-[#7c5896] font-medium">
                              {busy ? '导入中…' : formatDuration(item.durationMs / 1000) || '选用'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {songSource === 'link' && (
                <div className="space-y-2">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={linkInput}
                      onChange={(e) => setLinkInput(e.target.value)}
                      placeholder="直接粘贴网易云分享整段文案或歌曲链接"
                      className="flex-1 rounded-xl border border-[#e3d7ea] bg-[#fcfafd] px-3 py-2 text-[12px] text-[#2f2538]"
                    />
                    <button
                      type="button"
                      disabled={importing || !linkInput.trim()}
                      onClick={handleImportLink}
                      className="shrink-0 px-4 py-2 rounded-xl bg-[#8d61b0] text-white text-[12px] font-semibold disabled:opacity-50"
                    >
                      {importing ? '导入中' : '导入'}
                    </button>
                  </div>
                </div>
              )}

              {songSource === 'file' && (
                <div className="space-y-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="audio/*,.mp3,.wav,.m4a,.aac,.flac,.ogg"
                    onChange={handleUploadLocalRef}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={importing}
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full py-3 rounded-xl border border-dashed border-[#cbb2df] bg-[#faf6fc] text-[#674784] text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    <UploadSimple size={16} />
                    {importing ? '正在上传并登记…' : '从手机选一首带原唱人声的音频（≤ 5 分钟）'}
                  </button>
                </div>
              )}

              {refSong && (
                <div className="rounded-xl bg-[#eef8f0] border border-[#cde6d3] px-3 py-2 text-[11px] text-[#2f6b40] flex items-center justify-between gap-2">
                  <span className="truncate font-medium">
                    当前参考：《{refSong.title || '未命名'}》{refSong.durationSec ? ` · ${formatDuration(refSong.durationSec)}` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => setRefSong(null)}
                    className="shrink-0 text-[#4f845e] underline"
                  >
                    清除
                  </button>
                </div>
              )}

              {coverNote && (
                <div className="rounded-xl bg-[#fff7ec] border border-[#f2dfc4] px-3 py-2 text-[11px] text-[#855a27] leading-relaxed">
                  {coverNote}
                </div>
              )}
            </section>

            {/* 歌词与高级设置 */}
            <section className="rounded-2xl bg-white border border-[#eadff0] p-3.5 space-y-3 shadow-sm">
              <div className="text-[12px] font-bold text-[#49375a]">3. 核对歌名与歌词</div>
              <input
                type="text"
                value={coverTitle}
                onChange={(e) => setCoverTitle(e.target.value)}
                placeholder="歌名"
                className="w-full rounded-xl border border-[#e3d7ea] bg-[#fcfafd] px-3 py-2 text-[13px] text-[#2f2538]"
              />
              <textarea
                rows={7}
                value={coverLyrics}
                onChange={(e) => setCoverLyrics(e.target.value)}
                placeholder="选歌后会自动填好歌词；也可以直接粘 LRC 带时间戳歌词或纯文本歌词"
                className="w-full rounded-xl border border-[#e3d7ea] bg-[#fcfafd] px-3 py-2 text-[12px] leading-relaxed text-[#2f2538]"
              />

              {/* 折叠高级选项 */}
              <div className="border-t border-[#f0e8f5] pt-2.5">
                <button
                  type="button"
                  onClick={() => setShowAdvanced((v) => !v)}
                  className="w-full flex items-center justify-between text-[12px] font-semibold text-[#6e5288]"
                >
                  <span>唱法、降调与高级选项</span>
                  {showAdvanced ? <CaretUp size={15} /> : <CaretDown size={15} />}
                </button>

                {showAdvanced && (
                  <div className="mt-3 space-y-3">
                    <div>
                      <div className="text-[11px] font-medium text-[#736087] mb-1.5">唱法预设（英文术语防误拦）</div>
                      <div className="flex flex-wrap gap-1.5">
                        {HAIMIAN_SINGING_STYLES.map((st) => (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => {
                              setStyleId(st.id);
                              setStyleText(st.text);
                            }}
                            className={`px-2.5 py-1 rounded-full text-[11px] border ${
                              styleId === st.id
                                ? 'bg-[#8d61b0] border-[#8d61b0] text-white font-semibold'
                                : 'bg-white border-[#e3d7ea] text-[#5e4d6e]'
                            }`}
                          >
                            {st.label}
                          </button>
                        ))}
                      </div>
                      <textarea
                        rows={2}
                        value={styleText}
                        onChange={(e) => {
                          setStyleId('custom');
                          setStyleText(e.target.value);
                        }}
                        placeholder="英文唱法描述"
                        className="mt-2 w-full rounded-xl border border-[#e3d7ea] bg-[#fcfafd] px-2.5 py-1.5 text-[11px] text-[#2f2538]"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] text-[#736087] mb-1">降调（跨性别翻唱常用）</label>
                        <select
                          value={pitchShift}
                          onChange={(e) => setPitchShift(Number(e.target.value))}
                          className="w-full rounded-xl border border-[#e3d7ea] bg-[#fcfafd] px-2.5 py-2 text-[12px] text-[#2f2538]"
                        >
                          {HAIMIAN_PITCH_SHIFTS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#736087] mb-1">原唱声部</label>
                        <select
                          value={originalVoice}
                          onChange={(e) => setOriginalVoice(e.target.value as OriginalVoice)}
                          className="w-full rounded-xl border border-[#e3d7ea] bg-[#fcfafd] px-2.5 py-2 text-[12px] text-[#2f2538]"
                        >
                          <option value="unknown">自动 / 不指定</option>
                          <option value="female">原曲女声</option>
                          <option value="male">原曲男声</option>
                        </select>
                      </div>
                    </div>

                    <div className="pt-1 border-t border-[#f3ebf8] space-y-1.5">
                      <div className="text-[11px] text-[#736087]">兜底：手工粘贴海绵导入响应 JSON</div>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={manualReceipt}
                          onChange={(e) => setManualReceipt(e.target.value)}
                          placeholder='{"data":{"item":{"item_id":...}}}'
                          className="flex-1 rounded-xl border border-[#e3d7ea] bg-[#fcfafd] px-2.5 py-1.5 text-[11px] text-[#2f2538]"
                        />
                        <button
                          type="button"
                          onClick={handleApplyManualReceipt}
                          className="px-3 py-1.5 rounded-xl bg-[#f1e7f7] text-[#5e3d7a] text-[11px] font-semibold"
                        >
                          提取
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={singing}
                onClick={handleSubmitCover}
                className="w-full py-3 rounded-2xl bg-gradient-to-r from-[#d46f99] to-[#8d61b0] text-white text-[14px] font-bold shadow-sm inline-flex items-center justify-center gap-2 disabled:opacity-60 active:scale-[0.99]"
              >
                <Sparkle size={17} />
                {singing ? '正在生成中…' : `让 ${selectedChar?.name || 'TA'} 翻唱这首歌`}
              </button>
            </section>
          </>
        )}

        {/* ==================== Tab 2：原创演唱 ==================== */}
        {tab === 'original' && (
          <section className="rounded-2xl bg-white border border-[#eadff0] p-3.5 space-y-3 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[12px] font-bold text-[#49375a]">2. 准备原创歌词与曲风</div>
              <button
                type="button"
                onClick={() => setShowSongImportModal(true)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#f4ecf9] text-[#623e82] text-[11px] font-semibold"
              >
                <BookOpenText size={13} />
                从写歌 App 导入{songs.length ? ` (${songs.length})` : ''}
              </button>
            </div>

            <input
              type="text"
              value={origTitle}
              onChange={(e) => setOrigTitle(e.target.value)}
              placeholder="歌曲标题"
              className="w-full rounded-xl border border-[#e3d7ea] bg-[#fcfafd] px-3 py-2 text-[13px] text-[#2f2538]"
            />

            <div className="flex flex-wrap gap-1.5">
              {SECTION_CHIPS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setOrigLyrics((prev) => `${prev ? `${prev.trimEnd()}\n\n` : ''}${tag}\n`)}
                  className="px-2.5 py-1 rounded-lg bg-[#f6effa] text-[#6d4e8a] text-[11px] font-mono"
                >
                  + {tag}
                </button>
              ))}
            </div>

            <textarea
              rows={8}
              value={origLyrics}
              onChange={(e) => setOrigLyrics(e.target.value)}
              placeholder="写下或粘贴原创歌词（带 [verse] / [chorus] 段落标记效果更好）"
              className="w-full rounded-xl border border-[#e3d7ea] bg-[#fcfafd] px-3 py-2 text-[12px] leading-relaxed text-[#2f2538]"
            />

            <div>
              <div className="text-[11px] font-medium text-[#736087] mb-1.5">曲风与编曲预设</div>
              <div className="flex flex-wrap gap-1.5">
                {HAIMIAN_ORIGINAL_STYLES.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      setOrigStyleId(st.id);
                      setOrigStyleText(st.text);
                    }}
                    className={`px-2.5 py-1 rounded-full text-[11px] border ${
                      origStyleId === st.id
                        ? 'bg-[#8d61b0] border-[#8d61b0] text-white font-semibold'
                        : 'bg-white border-[#e3d7ea] text-[#5e4d6e]'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
              <textarea
                rows={2}
                value={origStyleText}
                onChange={(e) => {
                  setOrigStyleId('custom');
                  setOrigStyleText(e.target.value);
                }}
                placeholder="英文曲风与编曲描述"
                className="mt-2 w-full rounded-xl border border-[#e3d7ea] bg-[#fcfafd] px-2.5 py-1.5 text-[11px] text-[#2f2538]"
              />
            </div>

            <button
              type="button"
              disabled={singing}
              onClick={handleSubmitOriginal}
              className="w-full py-3 rounded-2xl bg-gradient-to-r from-[#6f97df] to-[#8d61b0] text-white text-[14px] font-bold shadow-sm inline-flex items-center justify-center gap-2 disabled:opacity-60 active:scale-[0.99]"
            >
              <MusicNotes size={17} />
              {singing ? '正在生成中…' : `让 ${selectedChar?.name || 'TA'} 用专属声音唱这首原创`}
            </button>
          </section>
        )}

        {/* 生成状态提示条 */}
        {statusText && tab !== 'library' && (
          <div className="rounded-2xl bg-[#f5eef9] border border-[#e2d1ee] px-3.5 py-2.5 text-[12px] text-[#5c4373] leading-relaxed flex items-center gap-2">
            {singing && <ArrowsClockwise size={15} className="shrink-0 animate-spin text-[#8d61b0]" />}
            <span>{statusText}</span>
          </div>
        )}

        {/* ==================== Tab 3：作品库 ==================== */}
        {tab === 'library' && (
          <section className="space-y-3">
            {works.length === 0 ? (
              <div className="rounded-2xl bg-white border border-[#eadff0] p-8 text-center space-y-2">
                <div className="w-12 h-12 rounded-2xl bg-[#f6effa] text-[#9b70bf] mx-auto flex items-center justify-center">
                  <MicrophoneStage size={24} />
                </div>
                <div className="text-[14px] font-bold text-[#3f2e50]">还没有翻唱或原创成品</div>
                <div className="text-[12px] text-[#847394]">
                  去「TA 翻唱」挑一首歌，或去「原创演唱」导入写歌 App 的歌词试试吧。
                </div>
              </div>
            ) : (
              works.map((work) => {
                const isThisPlaying = playingSong?.coverWorkId === work.id && playing;
                return (
                  <div
                    key={work.id}
                    className="rounded-2xl bg-white border border-[#eadff0] p-3.5 space-y-3 shadow-sm"
                  >
                    <div className="flex items-start gap-3">
                      <div
                        className="w-12 h-12 rounded-2xl shrink-0 flex items-center justify-center text-white shadow-sm"
                        style={{
                          background:
                            work.kind === 'cover'
                              ? 'linear-gradient(135deg, #e583a2 0%, #9b74d6 100%)'
                              : 'linear-gradient(135deg, #6fa0e6 0%, #9b74d6 100%)',
                        }}
                      >
                        <MusicNotes size={22} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`shrink-0 text-[10px] px-1.5 py-0.5 rounded-full font-semibold ${
                              work.kind === 'cover'
                                ? 'bg-[#fce9f0] text-[#b84b76]'
                                : 'bg-[#e8f0fc] text-[#456db3]'
                            }`}
                          >
                            {work.kind === 'cover' ? '翻唱' : '原创'}
                          </span>
                          <div className="text-[14px] font-bold text-[#332640] truncate">{work.title}</div>
                        </div>
                        <div className="text-[11px] text-[#7c6a8e] mt-1 flex flex-wrap gap-x-2 gap-y-0.5">
                          <span>演唱：{work.characterName}</span>
                          {work.note && <span>· {work.note}</span>}
                          {work.durationSec ? <span>· {formatDuration(work.durationSec)}</span> : null}
                          <span>· {formatSize(work.byteLength)}</span>
                          <span>· {formatDate(work.createdAt)}</span>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-4 gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handlePlayWork(work)}
                        className={`py-2 rounded-xl text-[11px] font-semibold inline-flex items-center justify-center gap-1 ${
                          isThisPlaying
                            ? 'bg-[#8d61b0] text-white'
                            : 'bg-[#f4ecf9] text-[#5e3d79]'
                        }`}
                      >
                        {isThisPlaying ? <Pause size={13} /> : <Play size={13} />}
                        {isThisPlaying ? '暂停' : '播放'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleExportWork(work)}
                        className="py-2 rounded-xl bg-[#f7f3fa] text-[#5e4d6e] text-[11px] font-semibold inline-flex items-center justify-center gap-1"
                      >
                        <UploadSimple size={13} />
                        保存
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenShare(work)}
                        className="py-2 rounded-xl bg-[#f7f3fa] text-[#5e4d6e] text-[11px] font-semibold inline-flex items-center justify-center gap-1"
                      >
                        <PaperPlaneTilt size={13} />
                        转发
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteWork(work)}
                        className={`py-2 rounded-xl text-[11px] font-semibold inline-flex items-center justify-center gap-1 ${
                          confirmDeleteId === work.id
                            ? 'bg-[#d94d66] text-white'
                            : 'bg-[#fdf1f3] text-[#b44357]'
                        }`}
                      >
                        <Trash size={13} />
                        {confirmDeleteId === work.id ? '确认删' : '删除'}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </section>
        )}
      </main>

      {/* 底部播放条（进度条 + 倍速滑条，当前正在播翻唱室曲目时显示） */}
      {playingSong?.coverWorkId && (
        <div className="shrink-0 px-4 py-2.5 pb-[max(12px,env(safe-area-inset-bottom))] bg-white border-t border-[#ece3f1] space-y-2 shadow-[0_-4px_16px_rgba(74,52,83,0.06)]">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[12px] font-bold text-[#342642] truncate">{playingSong.name}</div>
              <div className="text-[10px] text-[#837294] truncate">{playingSong.artists}</div>
            </div>
            <button
              type="button"
              onClick={togglePlay}
              className="shrink-0 w-9 h-9 rounded-full bg-[#8d61b0] text-white flex items-center justify-center active:scale-95"
              aria-label={playing ? '暂停' : '播放'}
            >
              {playing ? <Pause size={16} /> : <Play size={16} />}
            </button>
          </div>

          {/* 进度滑条 */}
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-mono text-[#837294] w-9 text-right shrink-0">
              {formatDuration(progress) || '0:00'}
            </span>
            <input
              type="range"
              min={0}
              max={1000}
              value={duration > 0 ? Math.min(1000, Math.round((progress / duration) * 1000)) : 0}
              onChange={(e) => seek(Number(e.target.value) / 1000)}
              aria-label="播放进度"
              className="flex-1 h-1.5 accent-[#8d61b0] cursor-pointer"
            />
            <span className="text-[10px] font-mono text-[#837294] w-9 shrink-0">
              {formatDuration(duration) || '0:00'}
            </span>
          </div>

          {/* 倍速滑条（0.75x ~ 1.50x，0.05x 精细微调） */}
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-medium text-[#6c5582] shrink-0">倍速</span>
            <input
              type="range"
              min={0.75}
              max={1.5}
              step={0.05}
              value={Math.max(0.75, Math.min(1.5, playbackRate))}
              onChange={(e) => setPlaybackRate(Number(e.target.value))}
              aria-label="播放倍速"
              className="flex-1 h-1.5 accent-[#d46f99] cursor-pointer"
            />
            <span className="text-[11px] font-mono font-semibold text-[#5e3d79] w-11 text-right shrink-0">
              {playbackRate.toFixed(2)}x
            </span>
            {Math.abs(playbackRate - 1) > 0.001 && (
              <button
                type="button"
                onClick={() => setPlaybackRate(1)}
                className="shrink-0 px-2 py-0.5 rounded-full bg-[#f4ecf9] text-[#6d488c] text-[10px] font-semibold"
              >
                1.0x
              </button>
            )}
          </div>
        </div>
      )}

      {/* 弹窗 1：设置与指引 */}
      {showSetup && (
        <SetupGuidePanel
          config={config}
          onChangeConfig={(next) => {
            setConfig(next);
            saveCoverConfig(next);
          }}
          onClose={() => setShowSetup(false)}
          onToast={(msg, type) => addToast(msg, type)}
        />
      )}

      {/* 弹窗 2：角色唱腔配置 */}
      {showVoiceModal && selectedChar && (
        <VoiceBindingModal
          character={selectedChar}
          apiConfig={apiConfig}
          endpointConfig={config}
          currentBinding={currentBinding}
          onBind={(voiceId, title) => {
            setBindings(saveVoiceBinding(selectedChar.id, { voiceId, title, updatedAt: Date.now() }));
            addToast(`已为「${selectedChar.name}」绑定唱腔`, 'success');
          }}
          onUnbind={() => {
            setBindings(removeVoiceBinding(selectedChar.id));
            addToast(`已解绑「${selectedChar.name}」的唱腔`, 'info');
          }}
          onOpenSettings={() => setShowSetup(true)}
          onClose={() => setShowVoiceModal(false)}
        />
      )}

      {/* 弹窗 3：从写歌 App 导入歌词 */}
      {showSongImportModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 p-0 sm:p-4">
          <div className="w-full max-w-md max-h-[75vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-white text-[#2f2538] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3.5 border-b border-[#ece3f1]">
              <h3 className="text-[15px] font-bold">从「写歌 App」导入歌词</h3>
              <button
                type="button"
                onClick={() => setShowSongImportModal(false)}
                className="p-1.5 rounded-full hover:bg-[#f2eaf6]"
              >
                <X size={18} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              {songs.length === 0 ? (
                <div className="text-center py-8 text-[12px] text-[#847394]">
                  「写歌 App」里还没有写好的歌曲，可以先去写歌 App 和 TA 写一首，或者直接在页面里输入歌词。
                </div>
              ) : (
                songs.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      const extracted = extractLyricsFromSongSheet(s);
                      setOrigTitle(s.title || '');
                      setOrigLyrics(extracted);
                      setShowSongImportModal(false);
                      addToast(`已导入《${s.title || '未命名'}》的歌词`, 'success');
                    }}
                    className="w-full text-left rounded-2xl border border-[#ece3f1] bg-[#fcfafd] hover:bg-[#f5eefb] p-3"
                  >
                    <div className="text-[13px] font-bold text-[#382a47] truncate">{s.title || '未命名歌曲'}</div>
                    <div className="text-[11px] text-[#837294] mt-0.5">
                      {(s.lines || []).length} 行歌词 · {s.genre || '自由风格'}
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* 弹窗 4：转发到私聊 */}
      {sharingWork && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 p-0 sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-white text-[#2f2538] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3.5 border-b border-[#ece3f1]">
              <h3 className="text-[15px] font-bold truncate">转发《{sharingWork.title}》到私聊</h3>
              <button
                type="button"
                onClick={() => setSharingWork(null)}
                className="p-1.5 rounded-full hover:bg-[#f2eaf6]"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-4 space-y-3">
              <div>
                <div className="text-[12px] font-medium text-[#5e4d6e] mb-1.5">发给哪位角色？</div>
                <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
                  {characters.map((ch) => (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => setShareTargetCharId(ch.id)}
                      className={`px-3 py-1.5 rounded-full text-[12px] border ${
                        shareTargetCharId === ch.id
                          ? 'bg-[#8d61b0] border-[#8d61b0] text-white font-semibold'
                          : 'bg-[#fcfafd] border-[#e3d7ea] text-[#4a3959]'
                      }`}
                    >
                      {ch.name}
                    </button>
                  ))}
                </div>
              </div>
              <input
                type="text"
                value={shareNote}
                onChange={(e) => setShareNote(e.target.value)}
                placeholder="附上一句话（可选，例如：你唱这首好好听！）"
                className="w-full rounded-xl border border-[#e3d7ea] bg-[#fcfafd] px-3 py-2 text-[12px] text-[#2f2538]"
              />
              <button
                type="button"
                disabled={!shareTargetCharId || sendingShare}
                onClick={handleConfirmShare}
                className="w-full py-2.5 rounded-xl bg-[#8d61b0] text-white text-[13px] font-semibold disabled:opacity-50"
              >
                {sendingShare ? '发送中…' : '发送并进入私聊'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default CharacterCoverApp;
