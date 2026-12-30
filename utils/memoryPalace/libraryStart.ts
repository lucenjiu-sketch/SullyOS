// WebGL availability depends on this device. Keep the choice within this user space.
export const LIBRARY_START_KEY = 'sully_memory_library_start_v1';

export function startsInLibrary(): boolean {
    try {
        if (typeof localStorage === 'undefined') return false;
        return localStorage.getItem(LIBRARY_START_KEY) === '1';
    } catch (error) {
        console.warn('[记忆宫殿] 读取首页偏好失败', LIBRARY_START_KEY, error);
        return false;
    }
}

export function rememberLibraryStart(enabled: boolean): boolean {
    try {
        if (enabled) localStorage.setItem(LIBRARY_START_KEY, '1');
        else localStorage.removeItem(LIBRARY_START_KEY);
        return true;
    } catch (error) {
        console.warn('[记忆宫殿] 保存首页偏好失败', LIBRARY_START_KEY, error);
        return false;
    }
}
