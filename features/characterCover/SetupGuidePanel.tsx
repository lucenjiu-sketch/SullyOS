import React, { useState } from 'react';
import { Check, Copy, Eye, EyeSlash, PlugsConnected, X } from '@phosphor-icons/react';
import { normalizeHaimianCookie } from './cookie';
import { normalizeWorkerUrl, testHaimianConnection } from './haimianClient';
import { HAIMIAN_COVER_WORKER_SOURCE } from './workerSource';
import type { CoverConfig } from './store';

interface Props {
  config: CoverConfig;
  onChangeConfig: (next: CoverConfig) => void;
  onClose: () => void;
  onToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const SetupGuidePanel: React.FC<Props> = ({ config, onChangeConfig, onClose, onToast }) => {
  const [workerUrl, setWorkerUrl] = useState(config.workerUrl);
  const [cookie, setCookie] = useState(config.cookie);
  const [showCookie, setShowCookie] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [showRawCode, setShowRawCode] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);

  const normalizedPreview = normalizeHaimianCookie(cookie);

  const handleSave = () => {
    const next: CoverConfig = {
      workerUrl: normalizeWorkerUrl(workerUrl),
      cookie: cookie.trim(),
    };
    setWorkerUrl(next.workerUrl);
    onChangeConfig(next);
    onToast('已保存到本机（不会写入备份文件）', 'success');
  };

  const handleTest = async () => {
    const next: CoverConfig = {
      workerUrl: normalizeWorkerUrl(workerUrl),
      cookie: cookie.trim(),
    };
    setWorkerUrl(next.workerUrl);
    onChangeConfig(next);
    setTesting(true);
    setTestResult(null);
    try {
      const res = await testHaimianConnection(next);
      setTestResult({
        ok: res.workerOk && (!normalizedPreview || res.voiceCount >= 0 && !res.message.includes('校验失败')),
        text: res.message,
      });
    } finally {
      setTesting(false);
    }
  };

  const handleCopyWorkerCode = async () => {
    try {
      await navigator.clipboard.writeText(HAIMIAN_COVER_WORKER_SOURCE);
      setCopiedCode(true);
      onToast('已复制完整 Worker 代码，去 Cloudflare 粘贴部署即可', 'success');
      window.setTimeout(() => setCopiedCode(false), 2500);
    } catch {
      setShowRawCode(true);
      onToast('当前环境不允许自动复制，请点下方代码框全选手动复制', 'info');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#faf7fb] text-[#2f2538]">
      {/* 顶栏 */}
      <div className="shrink-0 flex items-center justify-between px-4 pt-[max(12px,env(safe-area-inset-top))] pb-3 bg-white/90 border-b border-[#ece3f1]">
        <div>
          <h2 className="text-[16px] font-bold text-[#2f2538]">转发设置与部署指引</h2>
          <p className="text-[11px] text-[#7f708d] mt-0.5">独立 Cloudflare Worker · 仅存本机不进备份</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-2 rounded-full hover:bg-[#f2eaf6] text-[#5e4d6e]"
          aria-label="关闭设置与指引"
        >
          <X size={20} />
        </button>
      </div>

      {/* 主体滚动区 */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 pb-[max(24px,env(safe-area-inset-bottom))]">
        {/* 配置表单 */}
        <section className="rounded-2xl bg-white border border-[#eadff0] p-4 space-y-3 shadow-sm">
          <div className="text-[13px] font-bold text-[#3d2d4d]">一、填写连接信息</div>

          <div>
            <label className="block text-[12px] font-medium text-[#5e4d6e] mb-1">
              Cloudflare Worker 网址
            </label>
            <input
              type="url"
              value={workerUrl}
              onChange={(e) => setWorkerUrl(e.target.value)}
              placeholder="例如：https://haimian-cover.你的名字.workers.dev"
              className="w-full rounded-xl border border-[#e3d7ea] bg-[#fcfafd] px-3 py-2.5 text-[13px] text-[#2f2538] placeholder:text-[#a89ab5] focus:outline-none focus:border-[#a87bc7]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[12px] font-medium text-[#5e4d6e]">
                海绵音乐 Cookie（支持整段粘贴 / JSON / cookies.txt）
              </label>
              <button
                type="button"
                onClick={() => setShowCookie((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] text-[#7c5896] px-1.5 py-0.5 rounded-lg hover:bg-[#f4ecf8]"
              >
                {showCookie ? <EyeSlash size={13} /> : <Eye size={13} />}
                {showCookie ? '隐藏' : '显示'}
              </button>
            </div>
            {showCookie ? (
              <textarea
                rows={4}
                value={cookie}
                onChange={(e) => setCookie(e.target.value)}
                placeholder="登录 www.haimian.com 后复制 Cookie 粘到这里"
                className="w-full rounded-xl border border-[#e3d7ea] bg-[#fcfafd] px-3 py-2 text-[12px] text-[#2f2538] placeholder:text-[#a89ab5] focus:outline-none focus:border-[#a87bc7] font-mono break-all"
              />
            ) : (
              <input
                type="password"
                value={cookie}
                onChange={(e) => setCookie(e.target.value)}
                placeholder="登录 www.haimian.com 后复制 Cookie 粘到这里"
                className="w-full rounded-xl border border-[#e3d7ea] bg-[#fcfafd] px-3 py-2.5 text-[13px] text-[#2f2538] placeholder:text-[#a89ab5] focus:outline-none focus:border-[#a87bc7]"
              />
            )}
            {cookie.trim() && (
              <div className="text-[11px] mt-1 text-[#7f708d]">
                {normalizedPreview
                  ? `已识别有效 Cookie 字段（总长 ${normalizedPreview.length} 字符）`
                  : '暂未识别出有效键值，请确认粘贴的是完整的 Cookie 串或 JSON'}
              </div>
            )}
          </div>

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={handleSave}
              className="flex-1 py-2.5 rounded-xl bg-[#f1e7f7] text-[#5c3d75] text-[13px] font-semibold active:scale-[0.98]"
            >
              保存配置
            </button>
            <button
              type="button"
              onClick={handleTest}
              disabled={testing}
              className="flex-1 py-2.5 rounded-xl bg-[#8d61b0] text-white text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-60 active:scale-[0.98]"
            >
              <PlugsConnected size={16} />
              {testing ? '检测中…' : '测试连接'}
            </button>
          </div>

          {testResult && (
            <div
              className={`rounded-xl px-3 py-2.5 text-[12px] leading-relaxed ${
                testResult.ok
                  ? 'bg-[#eaf6ec] text-[#2d6a3e] border border-[#cde7d2]'
                  : 'bg-[#fff3ec] text-[#9a4b25] border border-[#f5d8c6]'
              }`}
            >
              {testResult.text}
            </div>
          )}
        </section>

        {/* 分步指引 */}
        <section className="rounded-2xl bg-white border border-[#eadff0] p-4 space-y-3.5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-[13px] font-bold text-[#3d2d4d]">二、免费部署独立 Worker（3～5 分钟，只做一次）</div>
              <div className="text-[11px] text-[#837294] mt-0.5">不懂代码也能照着点完，部署好后不用再管</div>
            </div>
          </div>

          <ol className="space-y-3 text-[12px] leading-relaxed text-[#463854]">
            <li className="rounded-xl bg-[#faf7fc] border border-[#eee5f4] p-3">
              <div className="font-bold text-[#3d2d4d] mb-1">第 1 步：打开 Cloudflare 免费账号</div>
              浏览器打开 <span className="font-mono text-[#7c5896]">https://dash.cloudflare.com</span>，用邮箱免费注册或登录（不需要绑信用卡）。
            </li>

            <li className="rounded-xl bg-[#faf7fc] border border-[#eee5f4] p-3">
              <div className="font-bold text-[#3d2d4d] mb-1">第 2 步：新建一个 Worker</div>
              在左侧菜单依次点：
              <span className="font-semibold text-[#5f3d7a]">「Build → Compute → Workers &amp; Pages」</span>（中文界面为「构建 → 计算 → Workers 和 Pages」），再点蓝色按钮 <span className="font-semibold text-[#5f3d7a]">「Create」→「Create Worker」</span>（或 Start with Hello World），起个名字（例如 <span className="font-mono">haimian-cover</span>），点 <span className="font-semibold text-[#5f3d7a]">「Deploy（部署）」</span>。
            </li>

            <li className="rounded-xl bg-[#faf7fc] border border-[#eee5f4] p-3 space-y-2">
              <div className="font-bold text-[#3d2d4d]">第 3 步：粘贴翻唱室转发代码并部署</div>
              <div>
                部署后点 <span className="font-semibold text-[#5f3d7a]">「Edit code（编辑代码）」</span>，先点下面这个紫色按钮复制完整代码，再回到 Cloudflare 编辑器里<strong>全选删掉原有示例代码 → 粘贴 → 点右上角「Deploy（部署）」</strong>：
              </div>
              <div className="flex flex-wrap gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={handleCopyWorkerCode}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#8d61b0] text-white text-[12px] font-semibold active:scale-[0.98]"
                >
                  {copiedCode ? <Check size={15} /> : <Copy size={15} />}
                  {copiedCode ? '已复制完整代码！' : '一键复制 Worker 代码'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowRawCode((v) => !v)}
                  className="px-3 py-2 rounded-xl border border-[#dfd2e9] bg-white text-[#644a7a] text-[12px]"
                >
                  {showRawCode ? '收起代码预览' : '手动查看/复制代码'}
                </button>
              </div>
              {showRawCode && (
                <textarea
                  readOnly
                  rows={8}
                  value={HAIMIAN_COVER_WORKER_SOURCE}
                  onFocus={(e) => e.currentTarget.select()}
                  className="w-full rounded-xl border border-[#dfd2e9] bg-white p-2.5 text-[11px] font-mono text-[#3d2d4d]"
                />
              )}
            </li>

            <li className="rounded-xl bg-[#faf7fc] border border-[#eee5f4] p-3">
              <div className="font-bold text-[#3d2d4d] mb-1">第 4 步：复制 Worker 网址填回上面</div>
              点左上角返回 Worker 详情页，把形如 <span className="font-mono text-[#7c5896]">https://haimian-cover.xxx.workers.dev</span> 的网址复制下来，粘进上面「Cloudflare Worker 网址」栏。
            </li>

            <li className="rounded-xl bg-[#faf7fc] border border-[#eee5f4] p-3">
              <div className="font-bold text-[#3d2d4d] mb-1">第 5 步：拿自己的海绵音乐 Cookie</div>
              <div className="space-y-1">
                <div>1）在浏览器打开 <span className="font-mono text-[#7c5896]">https://www.haimian.com</span> 并登录你的账号。</div>
                <div>2）电脑端按 <span className="font-mono">F12</span> 打开开发者工具 → 切到 <strong>Network（网络）</strong> → 刷新页面 → 随便点一条 <span className="font-mono">haimian.com</span> 请求 → 在右侧 <strong>Request Headers</strong> 里复制整行 <strong>Cookie</strong>；或者用浏览器 Cookie 导出扩展直接导出 JSON。</div>
                <div>3）整段粘进上方「海绵音乐 Cookie」栏，点 <strong>「测试连接」</strong>，看到绿色「连接成功」就能开始玩了！</div>
              </div>
            </li>
          </ol>
        </section>

        {/* 须知与安全提醒 */}
        <section className="rounded-2xl bg-[#fff8ef] border border-[#f2dfc6] p-4 text-[12px] leading-relaxed text-[#7c5627] space-y-1.5">
          <div className="font-bold text-[#6c471b]">使用前的小提醒</div>
          <div>• <strong>网络说明</strong>：Cloudflare 默认送的 <span className="font-mono">*.workers.dev</span> 在国内直连容易超时，使用 SullyOS 时开着梯子就能直通；如需免梯子，可在 Cloudflare Worker 的「设置 → 域和路由」里绑定自己的域名。</div>
          <div>• <strong>隐私保护</strong>：你的 Worker 网址和海绵 Cookie 仅保存在本机浏览器里，<strong>绝不会写入 SullyOS 备份文件</strong>，分享备份或换机包时不会泄露账号。</div>
          <div>• <strong>非官方接口说明</strong>：海绵音乐属于非官方网页适配，仅限个人自用；网易云 VIP 曲目按链接导入可能失败，换免费版或改传本地音频即可。</div>
        </section>
      </div>
    </div>
  );
};

export default SetupGuidePanel;
