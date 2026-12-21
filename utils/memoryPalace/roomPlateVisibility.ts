import type { PlateRoom, RoomPlate } from './types';
import { PLATE_ROOMS } from './types';

/**
 * 底色认知（房间门牌）发给模型的分模块可见性配置。
 *
 * 按角色持久化在 `CharacterProfile.roomPlateInjectionVisibility`：
 * - 缺省或某个房间未声明均视为开启（`true`），完全兼容旧角色和旧备份；
 * - 只控制「发给模型看」（包括对话注入、角色统计、彼方关系门牌、3D 小屋陪伴倾向），
 *   不删除门牌条目，也不影响封盒与认知消化的后台整理。
 */
export type RoomPlateInjectionVisibility = Partial<Record<PlateRoom, boolean>>;

export type ResolvedRoomPlateVisibility = Record<PlateRoom, boolean>;

export function isRoomPlateVisibleToModel(
    room: PlateRoom,
    visibility?: RoomPlateInjectionVisibility | null,
): boolean {
    if (!visibility || typeof visibility !== 'object') return true;
    return visibility[room] !== false;
}

export function resolveRoomPlateVisibility(
    visibility?: RoomPlateInjectionVisibility | null,
): ResolvedRoomPlateVisibility {
    return {
        user_room: isRoomPlateVisibleToModel('user_room', visibility),
        self_room: isRoomPlateVisibleToModel('self_room', visibility),
        bedroom: isRoomPlateVisibleToModel('bedroom', visibility),
        study: isRoomPlateVisibleToModel('study', visibility),
    };
}

export function getVisiblePlateRooms(
    visibility?: RoomPlateInjectionVisibility | null,
): PlateRoom[] {
    return PLATE_ROOMS.filter(room => isRoomPlateVisibleToModel(room, visibility));
}

export function filterVisibleRoomPlates(
    plates: RoomPlate[],
    visibility?: RoomPlateInjectionVisibility | null,
): RoomPlate[] {
    return plates.filter(plate => isRoomPlateVisibleToModel(plate.room, visibility));
}

export function toggleRoomPlateVisibility(
    current: RoomPlateInjectionVisibility | null | undefined,
    room: PlateRoom,
    enabled: boolean,
): ResolvedRoomPlateVisibility {
    return {
        ...resolveRoomPlateVisibility(current),
        [room]: enabled,
    };
}
