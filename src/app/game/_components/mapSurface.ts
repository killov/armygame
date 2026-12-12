import type { MapBlock, MapTile } from '@/lib/game/mapBlocks';
import type { Camera, Viewport } from './map2d/geometry';

export interface MapSurfaceProps {
    homeId: number;
    camera: Camera;
    viewport: Viewport;
    blocks: ReadonlyMap<string, MapBlock>;
    ownState: number;
    onCamera: (camera: Camera) => void;
    onCity: (city: NonNullable<MapTile['city']>) => void;
    onFailure: () => void;
}
