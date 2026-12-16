import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearLocalWindowReplies,
  getReplySyncWindowId,
  hasPendingRemoteStop,
  isRemoteReplyActive,
  PET_ACTIVE_REPLIES_STORAGE_KEY,
  PET_STOP_REQUESTS_STORAGE_KEY,
  publishLocalReplyState,
  REMOTE_REPLY_TTL_MS,
  requestRemoteReplyStop,
  STOP_TOMBSTONE_TTL_MS,
} from './floatingPetReplySync';

describe('floatingPetReplySync', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('does not treat the current window reply as a remote reply', () => {
    const now = 1_000_000;
    publishLocalReplyState('char-1', true, now);
    expect(isRemoteReplyActive('char-1', now + 1000)).toBe(false);

    publishLocalReplyState('char-1', false, now + 2000);
    expect(localStorage.getItem(PET_ACTIVE_REPLIES_STORAGE_KEY)).toBeNull();
  });

  it('detects another window active reply and expires stale entries after TTL', () => {
    const now = 2_000_000;
    localStorage.setItem(
      PET_ACTIVE_REPLIES_STORAGE_KEY,
      JSON.stringify({
        'char-2': { senderId: 'other-window', startedAt: now, updatedAt: now },
      }),
    );

    expect(isRemoteReplyActive('char-2', now + 5_000)).toBe(true);
    expect(isRemoteReplyActive('char-2', now + REMOTE_REPLY_TTL_MS)).toBe(true);
    expect(isRemoteReplyActive('char-2', now + REMOTE_REPLY_TTL_MS + 1)).toBe(false);
  });

  it('requestRemoteReplyStop clears remote active entry immediately and records stop tombstone', () => {
    const now = 3_000_000;
    localStorage.setItem(
      PET_ACTIVE_REPLIES_STORAGE_KEY,
      JSON.stringify({
        'char-3': { senderId: 'floating-pet-window', startedAt: now - 5000, updatedAt: now - 1000 },
      }),
    );
    expect(isRemoteReplyActive('char-3', now)).toBe(true);

    requestRemoteReplyStop('char-3', now);
    expect(isRemoteReplyActive('char-3', now)).toBe(false);

    const rawStops = JSON.parse(localStorage.getItem(PET_STOP_REQUESTS_STORAGE_KEY) || '{}');
    expect(rawStops['char-3']).toEqual({ senderId: getReplySyncWindowId(), stoppedAt: now });
  });

  it('hasPendingRemoteStop detects stop requests from another window and respects TTL', () => {
    const startedAt = 4_000_000;
    localStorage.setItem(
      PET_STOP_REQUESTS_STORAGE_KEY,
      JSON.stringify({
        'char-4': { senderId: 'main-app-window', stoppedAt: startedAt + 2000 },
      }),
    );

    expect(hasPendingRemoteStop('char-4', startedAt, startedAt + 5000)).toBe(true);
    // Stop timestamp from a much earlier round does not cancel a newer reply
    expect(hasPendingRemoteStop('char-4', startedAt + 10_000, startedAt + 11_000)).toBe(false);
    // Expired stop tombstone is ignored
    expect(hasPendingRemoteStop('char-4', startedAt, startedAt + 2000 + STOP_TOMBSTONE_TTL_MS + 1)).toBe(false);
  });

  it('clearLocalWindowReplies only removes entries owned by the current window', () => {
    const now = Date.now();
    publishLocalReplyState('char-mine', true, now);
    const current = JSON.parse(localStorage.getItem(PET_ACTIVE_REPLIES_STORAGE_KEY) || '{}');
    current['char-other'] = { senderId: 'other-window', startedAt: now, updatedAt: now };
    localStorage.setItem(PET_ACTIVE_REPLIES_STORAGE_KEY, JSON.stringify(current));

    clearLocalWindowReplies();
    const after = JSON.parse(localStorage.getItem(PET_ACTIVE_REPLIES_STORAGE_KEY) || '{}');
    expect(after['char-mine']).toBeUndefined();
    expect(after['char-other']).toBeDefined();
  });
});
