/**
 * 网易云链接/分享文案解析与候选匹配：
 * 解决手机端分享短链（163cn.tv）及 /song/数字 路径拿不到歌词的问题。
 */

export interface NeteaseCandidate {
  id: number;
  name: string;
  artists: string;
  durationMs: number;
}

/** 从网易云网页/App 链接或整段分享文案里提取歌曲数字 ID（支持 ?id= / &id= / /song/123）。 */
export function extractNeteaseSongIdFromText(raw: string): number | null {
  const text = String(raw || '');
  const queryMatch = text.match(/(?:music\.163\.com|163\.com)[^\s]*?[?&]id=(\d{4,16})/i);
  if (queryMatch?.[1]) return Number(queryMatch[1]);
  const pathMatch = text.match(/(?:music\.163\.com|163\.com)[^\s]*?\/song\/(\d{4,16})(?:[/?#]|$)/i);
  if (pathMatch?.[1]) return Number(pathMatch[1]);
  const fallbackQuery = text.match(/[?&]id=(\d{4,16})(?:&|$|\s)/);
  if (fallbackQuery?.[1]) return Number(fallbackQuery[1]);
  return null;
}

/** 从网易云分享文案（如「分享周杰伦的单曲《晴天》https://163cn.tv/...」）里提取歌名与歌手线索。 */
export function parseNeteaseShareHint(raw: string): { title: string; artist: string } {
  const text = String(raw || '').trim();
  const full = text.match(/分享(.+?)的单曲《([^》]+)》/);
  if (full) {
    return { artist: full[1].trim(), title: full[2].trim() };
  }
  const bookTitle = text.match(/《([^》]+)》/);
  if (bookTitle) {
    return { artist: '', title: bookTitle[1].trim() };
  }
  return { artist: '', title: '' };
}

function norm(value: string): string {
  return String(value || '')
    .toLowerCase()
    .replace(/[\s\-_·・()（）[\]【】'"`.,!?，。！？]/g, '');
}

/** 在网易云搜索结果中挑选最匹配目标歌名、歌手与时长的曲目。 */
export function pickBestNeteaseCandidate(
  candidates: NeteaseCandidate[],
  target: { title: string; artist?: string; durationSec?: number },
): NeteaseCandidate | null {
  if (!candidates.length) return null;
  const targetTitle = norm(target.title);
  const targetArtist = norm(target.artist || '');
  const targetSec = Number(target.durationSec || 0);

  let best: NeteaseCandidate | null = null;
  let bestScore = -Infinity;

  for (const item of candidates) {
    let score = 0;
    const itemTitle = norm(item.name);
    const itemArtist = norm(item.artists);

    if (targetTitle && itemTitle === targetTitle) score += 50;
    else if (targetTitle && (itemTitle.includes(targetTitle) || targetTitle.includes(itemTitle))) score += 25;

    if (targetArtist && itemArtist) {
      if (itemArtist === targetArtist || itemArtist.includes(targetArtist) || targetArtist.includes(itemArtist)) {
        score += 30;
      }
    }

    if (targetSec > 0 && item.durationMs > 0) {
      const diff = Math.abs(item.durationMs / 1000 - targetSec);
      if (diff <= 5) score += 35;
      else if (diff <= 15) score += 18;
      else if (diff <= 30) score += 5;
      else if (diff > 60) score -= 15;
    }

    if (score > bestScore) {
      bestScore = score;
      best = item;
    }
  }

  return best;
}
