// SPEC §11.25.1 Rooms layout, coordinate geometry and room definitions
import * as THREE from 'three';
import { OfficeModel } from './officeModel';
import { BoardroomModel } from './boardroomModel';
import { CorridorModel } from './corridorModel';
import { DressingModel } from './dressingModel';
import { TunnelModel } from './tunnelModel';
import { PressModel } from './pressModel';
import { GroundsModel } from './groundsModel';
import { HomeModel } from './homeModel';
import { TownModel } from './townModel';
import { clubColors } from './roomModel';
import { ENABLE_TOWN_DRIVING } from '../config/constants';
import type { RoomId, RoomDefinition, Point3D } from './types';

export const ROOM_DEFINITIONS: Record<RoomId, RoomDefinition> = {
  exterior: {
    id: 'exterior',
    name: 'Exterior',
    // Two-zone walkable exterior (docs/design/exterior/CONCEPT-FRONT-BACK.md):
    // Zone A (Front Plaza, x -48..+14.5, z -11.5..-37) + Zone B (Back Staff & Players' Compound, x +15..+60, z -37..+14).
    // Default start is the coach's MANAGER bay in the Back Compound facing the Players & Staff Entrance.
    bounds: {
      min: [-48, 0, -40],
      max: [60, 24, 15.5],
    },
    doorPosition: [20.6, 0, -9.8],
    cameraRail: {
      position: [-36, 2.8, -36],
      target: [-16, 8.2, -11.5],
      fov: 50,
    },
    hotspots: [
      {
        id: 'back_staff_door',
        name: 'Players & Staff Entrance · Corridor',
        position: [19.0, 1.1, -0.75],
        radius: 1.8,
        room: 'exterior',
        opens: { room: 'corridor' },
        touch: {
          hand: 'R',
          point: [18.38, 1.2, -2.05],
          normal: [1, 0, 0],
          kind: 'rest',
        },
      },
      {
        id: 'front_doors',
        name: 'Main Front Entrance · Reception',
        position: [-16.0, 1.1, -13.2],
        radius: 2.0,
        room: 'exterior',
        opens: { room: 'corridor' },
        touch: {
          hand: 'auto',
          point: [-16.0, 1.1, -11.6],
          normal: [0, 0, -1],
          kind: 'handle',
        },
      },
      {
        id: 'statue_plaza',
        name: 'Club Legend Statue',
        position: [-23.5, 1.2, -21.2],
        radius: 2.0,
        room: 'exterior',
      },
      {
        id: 'exterior_poster',
        name: 'Next Home Fixture',
        position: [-8.6, 1.5, -12.3],
        radius: 1.6,
        room: 'exterior',
        opens: { screen: 'fixtures' },
      },
      {
        id: 'team_bus_bay',
        name: 'First Team Coach · Dressing Room',
        position: [27.5, 1.2, -4.0],
        radius: 2.2,
        room: 'exterior',
        opens: { room: 'dressing', screen: 'preMatch' },
      },
      ...(ENABLE_TOWN_DRIVING
        ? [
            {
              id: 'manager_car_drive',
              name: 'Drive to Port Calloway & Home',
              position: [22.2, 1.0, -11.5] as Point3D,
              radius: 2.6,
              room: 'exterior' as RoomId,
              opens: { room: 'town' as RoomId, action: 'drive_from_stadium' },
            },
          ]
        : []),
    ],
  },

  corridor: {
    id: 'corridor',
    name: 'Corridor',
    // corridor.glb (docs/design/corridor): 32 m x 4.5 m, built in world coordinates. Floor plan:
    // docs/WIP-club-build.md §3. Pitch side wall at z 1.5, car-park side at z -3.0.
    bounds: {
      min: [-17, 0, -3.0],
      max: [15, 3.2, 1.5],
    },
    doorPosition: [-15.5, 1.1, -0.75],
    cameraRail: {
      position: [-16.2, 1.7, -0.6],
      target: [-6, 1.4, -0.9],
      fov: 55,
    },
    hotspots: [
      {
        id: 'door_office',
        name: 'Manager Office',
        position: [-12.0, 1.1, 1.4],
        radius: 1.1,
        room: 'corridor',
        opens: { room: 'office', screen: 'hub' },
        touch: {
          hand: 'R',
          point: [-12.3, 1.05, 1.45],
          normal: [0, 0, -1],
          kind: 'handle',
        },
      },
      {
        id: 'door_boardroom',
        name: 'Boardroom',
        position: [-6.6, 1.1, 1.4],
        radius: 1.1,
        room: 'corridor',
        opens: { room: 'boardroom' },
        touch: {
          hand: 'R',
          point: [-6.8999999999999995, 1.05, 1.45],
          normal: [0, 0, -1],
          kind: 'handle',
        },
      },
      {
        id: 'door_dressing',
        name: 'Dressing Room',
        position: [1.5, 1.1, 1.4],
        radius: 1.1,
        room: 'corridor',
        opens: { room: 'dressing', screen: 'squad' },
        touch: {
          hand: 'R',
          point: [1.2, 1.05, 1.45],
          normal: [0, 0, -1],
          kind: 'handle',
        },
      },
      {
        id: 'door_tunnel',
        name: 'Tunnel to the Pitch',
        position: [10.5, 1.1, 1.4],
        radius: 1.1,
        room: 'corridor',
        opens: { room: 'tunnel' },
        touch: {
          hand: 'R',
          point: [10.2, 1.05, 1.45],
          normal: [0, 0, -1],
          kind: 'handle',
        },
      },
      {
        id: 'door_press',
        name: 'Press Room',
        position: [-5.0, 1.1, -2.9],
        radius: 1.1,
        room: 'corridor',
        opens: { room: 'press' },
        touch: {
          hand: 'R',
          point: [-5.3, 1.05, -2.95],
          normal: [0, 0, 1],
          kind: 'handle',
        },
      },
      {
        id: 'door_training',
        name: 'Out to the Training Ground',
        position: [14.8, 1.1, -0.75],
        radius: 1.2,
        room: 'corridor',
        opens: { room: 'training', screen: 'training' },
        touch: {
          hand: 'R',
          point: [14.85, 1.0, -0.75],
          normal: [-1, 0, 0],
          kind: 'handle',
        },
      },
      {
        id: 'door_front',
        name: 'Front Doors',
        position: [-16.8, 1.1, -0.75],
        radius: 1.2,
        room: 'corridor',
        opens: { room: 'exterior' },
      },
    ],
  },

  office: {
    id: 'office',
    name: 'Manager Office',
    // office.glb (docs/design/office): 10 m x 8 m (28 Nov), door on the corridor (z 1.5, x -12). Seated at the desk
    // the coach faces the TV (-x); the window (+z) is on his left, the door (-z) on his right. Coordinates from
    // officeToWorld() in officeModel.ts.
    bounds: {
      min: [-16, 0, 1.5],
      max: [-8, 3.0, 11.5],
    },
    doorPosition: [-12, 1.1, 1.5],
    cameraRail: {
      position: [-15.4, 2.15, 2.1],
      target: [-10.4, 0.9, 6.5],
      fov: 58,
    },
    hotspots: [
      {
        id: 'seat_desk',
        name: 'Sit at the Desk',
        position: [-9.83, 0, 6.5], // The cushion is in front of the swivel base, facing -X.
        radius: 0.9,
        room: 'office',
        sit: {
          yaw: -Math.PI / 2,
          seatY: 0.02,
          pull: 0.74,
          backrest: { back: 0.7, height: 1.15, halfWidth: 0.29 },
        },
      },
      {
        id: 'desk_hub',
        name: 'Manager Desk',
        position: [-10.4, 0.78, 6.5],
        radius: 1.3,
        room: 'office',
        opens: { screen: 'hub' },
        touch: {
          hand: 'auto',
          point: [-9.95, 0.78, 6.5],
          normal: [0, 1, 0],
          kind: 'rest',
        },
        surfaceId: 'screen_desk',
        focusView: {
          position: [-15.5, 2.3, 6.5],
          target: [-10.3, 0.9, 6.5],
          fov: 52,
        },
      },
      {
        id: 'whiteboard_tactics',
        name: 'Tactics Table',
        position: [-13.4, 0.86, 6.5],
        radius: 1.5,
        room: 'office',
        opens: { screen: 'tactics' },
        touch: {
          hand: 'R',
          point: [-12.7, 0.86, 6.5],
          normal: [0, 1, 0],
          kind: 'brush', // the hand follows the magnet across the table screen
        },
        surfaceId: 'screen_table',
        focusView: {
          position: [-12.3, 3.0, 6.5],
          target: [-13.4, 0.85, 6.5],
          fov: 50,
        },
      },
      {
        id: 'wall_tv',
        name: 'Wall Broadcast TV',
        position: [-15.9, 1.75, 6.5],
        radius: 1.3,
        room: 'office',
        opens: { screen: 'league' },
        surfaceId: 'screen_tv',
        focusView: {
          position: [-13.7, 1.75, 6.5],
          target: [-15.95, 1.75, 6.5],
          fov: 40,
        },
      },
      {
        id: 'office_door',
        name: 'Corridor Door',
        position: [-12, 1.1, 1.55],
        radius: 1.2,
        room: 'office',
        opens: { room: 'corridor' },
        touch: {
          hand: 'L',
          point: [-11.7, 1.05, 1.55],
          normal: [0, 0, 1],
          kind: 'handle',
        },
      },
    ],
  },

  boardroom: {
    id: 'boardroom',
    name: 'Boardroom',
    // boardroom.glb (docs/design/boardroom/room): 6.4 m x 9 m, door wall on the corridor (z 1.5), window at the far
    // end (z 10.5). Coordinates from boardToWorld() in boardroomModel.ts.
    bounds: {
      min: [-7.8, 0, 1.5],
      max: [-1.4, 3.1, 10.5],
    },
    doorPosition: [-6.6, 1.1, 1.5],
    cameraRail: {
      position: [-5.05, 1.65, 1.9],
      target: [-4.6, 1.15, 10.5],
      fov: 55,
    },
    hotspots: [
      {
        id: 'seat_board',
        name: 'Take Your Seat',
        position: [-4.65, 0, 2.88],
        radius: 0.9,
        room: 'boardroom',
        sit: {
          yaw: 0,
          seatY: -0.06,
          pull: 0.38,
          backrest: { back: 0.22, height: 0.97, halfWidth: 0.2 },
        },
      },
      {
        id: 'board_table',
        name: 'Board Table',
        position: [-4.65, 0.76, 3.8],
        radius: 1.4,
        room: 'boardroom',

        touch: {
          hand: 'auto',
          point: [-4.65, 0.78, 3.45],
          normal: [0, 1, 0],
          kind: 'rest',
        },
        surfaceId: 'screen_board_papers',
      },
      {
        id: 'board_door',
        name: 'Corridor Door',
        position: [-6.6, 1.1, 1.55],
        radius: 0.9,
        room: 'boardroom',
        opens: { room: 'corridor' },
        touch: {
          hand: 'L',
          point: [-6.3, 1.05, 1.55],
          normal: [0, 0, 1],
          kind: 'handle',
        },
      },
    ],
  },

  dressing: {
    id: 'dressing',
    name: 'Dressing Room',
    // dressing.glb (docs/design/dressing-room/room), world coordinates: x 0..8, z 1.5..11.5, the front wall on the
    // corridor, the U of lockers round the back and sides. The default shot looks past the coach at the squad.
    bounds: {
      min: [0, 0, 1.5],
      max: [8, 3.1, 11.5],
    },
    doorPosition: [1.5, 1.1, 1.5],
    cameraRail: {
      position: [4, 2.15, 1.95],
      target: [4, 1.0, 11.5],
      fov: 58,
    },
    hotspots: [
      {
        id: 'squad_board',
        name: 'Squad Board',
        position: [5.3, 1.6, 1.7],
        radius: 1.3,
        room: 'dressing',
        opens: { screen: 'squad' },
        touch: {
          hand: 'R',
          point: [5.3, 1.4, 2.6],
          normal: [0, 0, 1],
          kind: 'brush',
        },
        surfaceId: 'screen_squad_board',
      },
      {
        id: 'dressing_board',
        name: 'Briefing Board',
        position: [6.6, 1.45, 3.4],
        radius: 1.2,
        room: 'dressing',
        opens: { screen: 'preMatch' },
        touch: {
          hand: 'R',
          point: [6.0, 1.4, 4.2],
          normal: [-0.6, 0, 0.8],
          kind: 'brush',
        },
        surfaceId: 'screen_brief_board',
      },
      {
        id: 'dressing_door',
        name: 'Corridor Door',
        position: [1.5, 1.1, 1.6],
        radius: 1.0,
        room: 'dressing',
        opens: { room: 'corridor' },
        touch: {
          hand: 'R',
          point: [1.2, 1.05, 1.6],
          normal: [0, 0, 1],
          kind: 'handle',
        },
      },
    ],
  },

  tunnel: {
    id: 'tunnel',
    name: 'Tunnel',
    // tunnel.glb (docs/design/tunnel), world coordinates: the tunnel x 9..12 from the corridor arch (z 1.5) to the
    // mouth (z 26), then the pitch (near touchline z 29, x -42..63). Midweek the coach can walk out onto it.
    bounds: {
      min: [-40, 0, 1.5],
      max: [61, 30, 95],
    },
    doorPosition: [10.5, 1.1, 1.8],
    cameraRail: {
      position: [10.1, 1.6, 3.0],
      target: [10.5, 0.6, 32],
      fov: 52,
    },
    hotspots: [
      {
        id: 'seat_dugout',
        name: 'Sit in the Dugout',
        // Sixth cushion, near its front lip so the standing capsule clears the fixed bench.
        position: [1.8, -0.6, 28.05],
        radius: 0.9,
        room: 'tunnel',
        sit: { yaw: 0, seatY: 0.05 },
      },
      {
        id: 'tunnel_corridor',
        name: 'Back to the Corridor',
        position: [10.5, 1.1, 1.8],
        radius: 1.2,
        room: 'tunnel',
        opens: { room: 'corridor' },
      },
      {
        id: 'tunnel_plate',
        name: 'The Touch Plate',
        position: [9.1, 1.75, 13.75],
        radius: 1.0,
        room: 'tunnel',
        touch: {
          hand: 'L',
          point: [9.02, 1.75, 13.75],
          normal: [1, 0, 0],
          kind: 'rest',
        },
      },
      {
        id: 'centre_circle',
        name: 'Centre Circle',
        position: [10.5, -0.6, 63],
        radius: 2.5,
        room: 'tunnel',
      },
    ],
  },

  training: {
    id: 'training',
    name: 'Training Ground',
    // grounds.glb (docs/design/training/ground), world coordinates: the path from the corridor's side door (x 18)
    // east then south past the car park to the gate (30, -42); pitches x 30..120, z -45..-105 and -111..-171; the
    // week board on the near touchline by the gate.
    bounds: {
      min: [18, 0, -178],
      max: [132, 20, 1.5],
    },
    doorPosition: [18.6, 1.1, -0.75],
    cameraRail: {
      position: [37, 1.7, -46.5],
      target: [70, 0.5, -80],
      fov: 52,
    },
    hotspots: [
      {
        id: 'training_clipboard',
        name: 'The Week Board',
        position: [34, 1.55, -43.6],
        radius: 1.6,
        room: 'training',
        opens: { screen: 'training' },
        touch: {
          hand: 'R',
          point: [34, 1.4, -42.6],
          normal: [0, 0, 1],
          kind: 'brush',
        },
        surfaceId: 'screen_week_board',
      },
      {
        id: 'training_side_door',
        name: 'Players & Staff Entrance · Back Inside',
        position: [19.0, 1.1, -0.75],
        radius: 1.8,
        room: 'training',
        opens: { room: 'corridor' },
      },
    ],
  },

  press: {
    id: 'press',
    name: 'Press Room',
    // press.glb (docs/design/press/room), world coordinates: x -10..0, z -11..-3, the door in the corridor wall at
    // x -5; the top table on its stage at the far end (z -9.8), the TV cameras on the riser by the door.
    bounds: {
      min: [-10, 0, -11],
      max: [0, 3.2, -3],
    },
    doorPosition: [-5, 1.1, -3.1],
    cameraRail: {
      position: [-3.0, 2.3, -3.5],
      target: [-5, 1.1, -9.7],
      fov: 55,
    },
    hotspots: [
      {
        id: 'seat_top_table',
        name: 'Sit at the Top Table',
        position: [-5.55, 0.26, -10.24],
        radius: 0.9,
        room: 'press',
        sit: {
          yaw: 0,
          seatY: -0.06,
          pull: 0.33,
          backrest: { back: 0.22, height: 0.97, halfWidth: 0.2 },
        },
      },
      {
        id: 'press_table',
        name: 'Top Table',
        position: [-5.55, 1.0, -9.58],
        radius: 1.4,
        room: 'press',
        opens: { scene: 'press_conference' },
        touch: {
          hand: 'auto',
          point: [-5.55, 1.02, -9.85],
          normal: [0, 1, 0],
          kind: 'rest',
        },
      },
      {
        id: 'press_door',
        name: 'Corridor Door',
        position: [-5, 1.1, -3.2],
        radius: 1.0,
        room: 'press',
        opens: { room: 'corridor' },
        touch: {
          hand: 'L',
          point: [-4.7, 1.05, -3.2],
          normal: [0, 0, -1],
          kind: 'handle',
        },
      },
    ],
  },

  home: {
    id: 'home',
    name: "Manager's House",
    bounds: {
      min: [-4.4, 0, -3.9],
      max: [4.4, 2.95, 3.9],
    },
    doorPosition: [0.0, 0, 1.4],
    cameraRail: {
      position: [0.4, 1.75, 3.1],
      target: [-0.4, 1.15, -2.0],
      fov: 56,
    },
    hotspots: [
      {
        id: 'home_door',
        name: 'Step Outside · Driveway & Car',
        position: [0.0, 1.1, 3.65],
        radius: 1.4,
        room: 'home',
        opens: { room: 'town' },
      },
      {
        id: 'home_paper',
        name: 'Read The Local Gazette · Inbox',
        position: [1.92, 0.9, -1.15],
        radius: 1.5,
        room: 'home',
        opens: { screen: 'inbox' },
      },
      {
        id: 'home_tv',
        name: 'Morning Briefing · League Table',
        position: [-2.05, 1.4, 0.85],
        radius: 1.6,
        room: 'home',
        opens: { screen: 'league' },
      },
      {
        id: 'home_chair',
        name: 'Relax in Armchair',
        position: [-0.45, 0, -0.8],
        radius: 1.2,
        room: 'home',
        sit: { yaw: -Math.PI / 2, seatY: 0 },
      },
    ],
  },

  town: {
    id: 'town',
    name: 'Port Calloway',
    bounds: {
      min: [-80, 0, -38],
      max: [84, 30, 42],
    },
    doorPosition: [-55.4, 0, 39.2],
    cameraRail: {
      position: [-62, 3.2, 34],
      target: [-18, 2.4, 40],
      fov: 54,
    },
    hotspots: [
      {
        id: 'town_home_door',
        name: "Enter Manager's House",
        position: [-56.2, 1.1, 40.2],
        radius: 1.9,
        room: 'town',
        opens: { room: 'home' },
      },
      {
        id: 'town_pub',
        name: 'The Anchor & Whistle · Chat with Supporters',
        position: [-18.2, 1.1, 39.6],
        radius: 3.4,
        room: 'town',
        opens: { action: 'town_pub_chat' },
      },
      {
        id: 'town_club_shop',
        name: 'High Street Club Shop · Club & Finances',
        position: [12.0, 1.1, 39.8],
        radius: 3.2,
        room: 'town',
        opens: { screen: 'club' },
      },
      {
        id: 'town_cafe',
        name: 'The Quay Coffee House · Meet Harbour Scout',
        position: [37.5, 1.1, 39.5],
        radius: 3.4,
        room: 'town',
        opens: { action: 'town_cafe_scout', screen: 'transfers' },
      },
      {
        id: 'town_stadium_gate',
        name: 'The Lanternworks · Security Gatehouse',
        position: [77.8, 1.2, 0.0],
        radius: 4.5,
        room: 'town',
        opens: { room: 'exterior' },
      },
    ],
  },
};

/** Screen to Room Mapping (§11.25.1) */
export function getRoomForScreen(screen: string): RoomId {
  switch (screen) {
    case 'title':
    case 'newGame':
      return 'exterior';
    case 'boardMeeting':
    case 'sacked':
      return 'boardroom';
    case 'squad':
    case 'preMatch':
    case 'fullTime':
      return 'dressing';
    case 'training':
      return 'training';
    case 'press':
      return 'press';
    case 'match':
      return 'tunnel';
    case 'hub':
    case 'inbox':
    case 'club':
    case 'transfers':
    case 'tactics':
    case 'league':
    case 'fixtures':
    case 'weekSummary':
    default:
      return 'office';
  }
}

/** Builds procedural 3D shell for a room */
export function buildRoomMesh(roomId: RoomId): THREE.Group {
  const group = new THREE.Group();
  group.name = `Room_${roomId}`;
  const def = ROOM_DEFINITIONS[roomId];
  const b = def.bounds;
  const w = b.max[0] - b.min[0];
  const h = b.max[1] - b.min[1];
  const d = b.max[2] - b.min[2];
  const cx = (b.min[0] + b.max[0]) / 2;
  const cy = (b.min[1] + b.max[1]) / 2;
  const cz = (b.min[2] + b.max[2]) / 2;

  // Floor material & mesh
  const floorGeo = new THREE.PlaneGeometry(w, d);
  floorGeo.rotateX(-Math.PI / 2);
  const floorColor = roomId === 'training' ? 0x2e5628 : roomId === 'office' ? 0x221c17 : 0x1f232a;
  const floorMat = new THREE.MeshStandardMaterial({
    color: floorColor,
    roughness: roomId === 'training' ? 0.9 : 0.7,
    metalness: 0.1,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.position.set(cx, b.min[1], cz);
  floor.receiveShadow = true;
  group.add(floor);

  // Ceiling, walls, and ceiling lights for indoor rooms only (prevents grey box flash while town.glb / grounds.glb load)
  const isOutdoor = roomId === 'exterior' || roomId === 'training' || roomId === 'town';
  if (!isOutdoor) {
    const ceilGeo = new THREE.PlaneGeometry(w, d);
    ceilGeo.rotateX(Math.PI / 2);
    const ceilMat = new THREE.MeshStandardMaterial({
      color: 0x181a1e,
      roughness: 0.9,
    });
    const ceil = new THREE.Mesh(ceilGeo, ceilMat);
    ceil.position.set(cx, b.max[1], cz);
    group.add(ceil);

    // Walls
    const wallMat = new THREE.MeshStandardMaterial({
      color: roomId === 'office' ? 0x2a2824 : roomId === 'boardroom' ? 0x281e18 : 0x242830,
      roughness: 0.85,
      metalness: 0.05,
    });

    // Back wall (max Z)
    const backGeo = new THREE.BoxGeometry(w, h, 0.15);
    const backWall = new THREE.Mesh(backGeo, wallMat);
    backWall.position.set(cx, cy, b.max[2]);
    group.add(backWall);

    // Left wall (min X)
    const leftGeo = new THREE.BoxGeometry(0.15, h, d);
    const leftWall = new THREE.Mesh(leftGeo, wallMat);
    leftWall.position.set(b.min[0], cy, cz);
    group.add(leftWall);

    // Right wall (max X)
    const rightGeo = new THREE.BoxGeometry(0.15, h, d);
    const rightWall = new THREE.Mesh(rightGeo, wallMat);
    rightWall.position.set(b.max[0], cy, cz);
    group.add(rightWall);

    // Front wall (min Z, with door gap if corridor/room boundary)
    const frontGeo = new THREE.BoxGeometry(w, h, 0.15);
    const frontWall = new THREE.Mesh(frontGeo, wallMat);
    frontWall.position.set(cx, cy, b.min[2]);
    group.add(frontWall);
  }

  // Ceiling lights for indoor rooms
  if (!isOutdoor) {
    const lightColor =
      roomId === 'office' ? 0xffe8cc : roomId === 'boardroom' ? 0xffecd0 : 0xdde6f0;
    const lightIntensity = roomId === 'corridor' ? 1.5 : 2.5;
    const lightCount = roomId === 'corridor' ? 4 : 2;
    const lightY = b.max[1] - 0.15;

    for (let i = 0; i < lightCount; i++) {
      const t = (i + 0.5) / lightCount;
      const lx = b.min[0] + t * w;
      const lz = (b.min[2] + b.max[2]) / 2;
      const light = new THREE.PointLight(lightColor, lightIntensity, w * 1.5);
      light.position.set(lx, lightY, lz);
      group.add(light);

      // Visible fixture
      const fixtureGeo = new THREE.BoxGeometry(0.6, 0.04, 0.3);
      const fixtureMat = new THREE.MeshBasicMaterial({ color: lightColor });
      const fixture = new THREE.Mesh(fixtureGeo, fixtureMat);
      fixture.position.set(lx, lightY - 0.02, lz);
      group.add(fixture);
    }
  }

  // Room-specific props
  const woodDark = new THREE.MeshStandardMaterial({ color: 0x3d2719, roughness: 0.4 });
  const woodMahog = new THREE.MeshStandardMaterial({ color: 0x2b1a11, roughness: 0.3 });
  const metalGrey = new THREE.MeshStandardMaterial({
    color: 0x5a5e64,
    roughness: 0.5,
    metalness: 0.3,
  });
  const leather = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.6 });
  const fabric = new THREE.MeshStandardMaterial({ color: 0x2a2a3a, roughness: 0.8 });

  if (roomId === 'boardroom') {
    group.userData.model = new BoardroomModel(group);
  }
  if (roomId === 'corridor') {
    group.userData.model = new CorridorModel(group);
  }
  if (roomId === 'dressing') {
    group.userData.model = new DressingModel(group);
  }
  if (roomId === 'tunnel') {
    group.userData.model = new TunnelModel(group);
  }
  if (roomId === 'press') {
    group.userData.model = new PressModel(group);
  }
  if (roomId === 'exterior' || roomId === 'training') {
    group.userData.model = new GroundsModel(group);
  }
  if (roomId === 'home') {
    group.userData.model = new HomeModel(group);
  }
  if (roomId === 'town') {
    group.userData.model = new TownModel(group);
  }

  if (roomId === 'office') {
    // The real office (office.glb) replaces everything below once it loads; this box room is the fallback.
    group.userData.office = new OfficeModel(group);
    group.userData.model = group.userData.office;
    // Desk
    const desk = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.74, 1.2), woodDark);
    desk.position.set(-12, 0.37, 7.3);
    desk.castShadow = true;
    desk.receiveShadow = true;
    group.add(desk);

    // Desk chair
    const chairSeat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.5), leather);
    chairSeat.position.set(-12, 0.48, 6.0);
    group.add(chairSeat);
    const chairBack = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.6, 0.06), leather);
    chairBack.position.set(-12, 0.78, 5.75);
    group.add(chairBack);

    // Guest chairs (2)
    for (const zOff of [-0.5, 0.5]) {
      const gc = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.06, 0.45), fabric);
      gc.position.set(-12 + zOff * 2.0, 0.42, 8.5);
      group.add(gc);
      const gb = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.5, 0.06), fabric);
      gb.position.set(-12 + zOff * 2.0, 0.67, 8.72);
      group.add(gb);
    }

    // Whiteboard on right wall
    const wbFrame = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.3, 2.1), metalGrey);
    wbFrame.position.set(-7.2, 1.5, 5.5);
    group.add(wbFrame);
    const wbSurface = new THREE.Mesh(
      new THREE.PlaneGeometry(2.0, 1.2),
      new THREE.MeshStandardMaterial({ color: 0xededed, roughness: 0.2 }),
    );
    wbSurface.rotation.y = -Math.PI / 2;
    wbSurface.position.set(-7.24, 1.5, 5.5); // camera side of the frame (frame spans x -7.23..-7.17)
    wbSurface.name = 'whiteboard_surface';
    group.add(wbSurface);

    // Wall TV on left wall
    const tvFrame = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 1.05, 1.65),
      new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.1 }),
    );
    tvFrame.position.set(-16.92, 1.7, 5.5);
    group.add(tvFrame);
    const tvScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 0.9),
      new THREE.MeshBasicMaterial({ color: 0x0a1428 }),
    );
    tvScreen.rotation.y = Math.PI / 2;
    tvScreen.position.set(-16.88, 1.7, 5.5); // just in front of the frame face at -16.89
    tvScreen.name = 'tv_surface';
    group.add(tvScreen);

    // Bookshelf on back wall
    const shelfMat = woodDark;
    for (let si = 0; si < 3; si++) {
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.04, 0.3), shelfMat);
      shelf.position.set(-9.5, 0.6 + si * 0.6, 9.3);
      group.add(shelf);
    }
    // Shelf sides
    for (const sx of [-0.8, 0.8]) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.8, 0.3), shelfMat);
      side.position.set(-9.5 + sx, 0.9, 9.3);
      group.add(side);
    }

    // Filing cabinet
    const cabinet = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.1, 0.6), metalGrey);
    cabinet.position.set(-15.5, 0.55, 8.8);
    cabinet.castShadow = true;
    group.add(cabinet);

    // Coat hooks on wall near door
    const hookRail = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.06, 0.06), woodDark);
    hookRail.position.set(-13.5, 1.8, 1.65);
    group.add(hookRail);
  } else if (roomId === 'dressing') {
    // Crest on floor
    const crestGeo = new THREE.CircleGeometry(1.6, 24);
    crestGeo.rotateX(-Math.PI / 2);
    const crest = new THREE.Mesh(
      crestGeo,
      new THREE.MeshBasicMaterial({ color: clubColors().secondary }),
    );
    crest.position.set(-5, 0.01, -7.0);
    group.add(crest);

    // Benches along walls (L-shaped)
    const benchMat = woodDark;
    for (const bx of [-13, -8, -3, 2]) {
      const bench = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.42, 0.5), benchMat);
      bench.position.set(bx, 0.21, -11.5);
      group.add(bench);
    }
    for (const bx of [-13, -8, -3, 2]) {
      const bench = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.42, 0.5), benchMat);
      bench.position.set(bx, 0.21, -2.5);
      group.add(bench);
    }

    // Lockers along back wall
    const lockerMat = metalGrey;
    for (let li = 0; li < 16; li++) {
      const locker = new THREE.Mesh(new THREE.BoxGeometry(0.5, 2.0, 0.4), lockerMat);
      locker.position.set(-14.0 + li * 1.15, 1.0, -12.1);
      group.add(locker);
    }

    // Tactical flipchart stand
    const standBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(0.9, 1.3),
      new THREE.MeshStandardMaterial({ color: 0xdddddd, roughness: 0.3 }),
    );
    standBoard.position.set(-2.0, 1.3, -5.97);
    standBoard.name = 'flipchart_surface';
    group.add(standBoard);
    const standLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.8, 6), metalGrey);
    standLeg.position.set(-2.0, 0.9, -6.1);
    group.add(standLeg);
  } else if (roomId === 'boardroom') {
    // Long table
    const table = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.74, 5.0), woodMahog);
    table.position.set(0, 0.37, 7.5);
    table.castShadow = true;
    table.receiveShadow = true;
    group.add(table);

    // Chairs around table (8 total)
    for (let ci = 0; ci < 4; ci++) {
      const cz = 5.5 + ci * 1.2;
      for (const side of [-1, 1]) {
        const seat = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.06, 0.45), leather);
        seat.position.set(side * 1.5, 0.42, cz);
        group.add(seat);
        const back = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.5, 0.06), leather);
        back.position.set(side * 1.5, 0.67, cz + side * -0.22);
        group.add(back);
      }
    }

    // Framed photos on back wall
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x3a2a1a, roughness: 0.5 });
    for (let fi = 0; fi < 3; fi++) {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.6, 0.04), frameMat);
      frame.position.set(-2.0 + fi * 2.0, 2.0, 11.4);
      group.add(frame);
      const photo = new THREE.Mesh(
        new THREE.BoxGeometry(0.65, 0.45, 0.01),
        new THREE.MeshBasicMaterial({ color: 0x1a1510 }),
      );
      photo.position.set(-2.0 + fi * 2.0, 2.0, 11.37);
      group.add(photo);
    }
  } else if (roomId === 'press') {
    // Press table
    const pTable = new THREE.Mesh(
      new THREE.BoxGeometry(3.6, 0.74, 0.9),
      new THREE.MeshStandardMaterial({ color: 0x1b2d4f, roughness: 0.5 }),
    );
    pTable.position.set(15, 0.37, 7.5);
    pTable.castShadow = true;
    group.add(pTable);

    // Microphones on table
    for (const mx of [-0.6, 0, 0.6]) {
      const mic = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.35, 6), metalGrey);
      mic.position.set(15 + mx, 0.92, 7.5);
      group.add(mic);
      const micHead = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), metalGrey);
      micHead.position.set(15 + mx, 1.1, 7.5);
      group.add(micHead);
    }

    // Backdrop panel
    const backdrop = new THREE.Mesh(
      new THREE.BoxGeometry(4.0, 2.4, 0.08),
      new THREE.MeshStandardMaterial({ color: 0x101828, roughness: 0.9 }),
    );
    backdrop.position.set(15, 1.6, 9.3);
    group.add(backdrop);

    // Journalist chairs (3 rows)
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 5; col++) {
        const jc = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.06, 0.4), fabric);
        jc.position.set(13 + col * 1.0, 0.42 + row * 0.15, 4.5 - row * 1.2);
        group.add(jc);
      }
    }
  } else if (roomId === 'corridor') {
    // Doors along walls (visual indicators)
    const doorMat = new THREE.MeshStandardMaterial({ color: 0x2a1f14, roughness: 0.5 });
    const doorPositions = [
      { x: -12, z: 1.42, label: 'MANAGER' },
      { x: 0, z: 1.42, label: 'BOARDROOM' },
      { x: 15, z: 1.42, label: 'PRESS' },
      { x: -5, z: -1.42, label: 'DRESSING' },
    ];
    for (const dp of doorPositions) {
      const door = new THREE.Mesh(new THREE.BoxGeometry(1.0, 2.1, 0.1), doorMat);
      door.position.set(dp.x, 1.05, dp.z);
      group.add(door);
      // Door frame
      const frameMat2 = new THREE.MeshStandardMaterial({ color: 0x1a140e, roughness: 0.6 });
      const frameTop = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.08, 0.14), frameMat2);
      frameTop.position.set(dp.x, 2.14, dp.z);
      group.add(frameTop);
    }

    // Skirting board along walls
    const skirtMat = new THREE.MeshStandardMaterial({ color: 0x1a1a20, roughness: 0.7 });
    const skirtFront = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, 0.03), skirtMat);
    skirtFront.position.set(cx, 0.06, b.max[2] - 0.08);
    group.add(skirtFront);
    const skirtBack = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, 0.03), skirtMat);
    skirtBack.position.set(cx, 0.06, b.min[2] + 0.08);
    group.add(skirtBack);
  } else if (roomId === 'tunnel') {
    // Tunnel walls narrowing toward pitch
    const tunnelMat = new THREE.MeshStandardMaterial({ color: 0x1c2028, roughness: 0.9 });
    // Pitch light at the end (emissive glow)
    const pitchGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(4, 3),
      new THREE.MeshBasicMaterial({ color: 0x3a5a2e }),
    );
    pitchGlow.position.set(-5, 1.5, -24.3);
    group.add(pitchGlow);

    const pitchLight = new THREE.PointLight(0x88bb66, 3, 15);
    pitchLight.position.set(-5, 2.0, -24);
    group.add(pitchLight);
  }

  return group;
}
