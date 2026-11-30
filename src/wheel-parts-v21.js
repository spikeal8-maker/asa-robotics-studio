import * as THREE from 'three';
import {WHEEL_PLATE_MODELS_V21,WHEEL_PLATE_FILES_V21} from '../assets/wheel-v21/generated.js';
import {userChassisModels} from './user-chassis.js';
import {ROUND_V9_MODELS} from '../assets/round-v9/generated.js';

const keys=Object.freeze({
  'chassis-user-platform':'tt-narrow','topPlate-user-copy':'tt-narrow',
  'chassis-user-platform-wide':'tt-wide','topPlate-user-wide-copy':'tt-wide',
  'chassis-round-160':'round','topPlate-round-160':'round',
});

/** Existing contours are preserved; these derivatives only drill the stated
 * local mounts/shaft slots. Data and downloads come from the same CAD build. */
export function buildWheelPlateV21(spec={}) {
  const key=keys[spec.id],data=WHEEL_PLATE_MODELS_V21[key];if(!data)return null;
  const group=new THREE.Group();
  for(const part of data.parts){
    const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(part.positions,3));geometry.setIndex(part.indices);geometry.computeVertexNormals();
    const mesh=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color:part.color,roughness:.64,metalness:.04,side:THREE.DoubleSide}));mesh.name=part.name;mesh.castShadow=mesh.receiveShadow=true;group.add(mesh);
  }
  const previous=key==='round'?ROUND_V9_MODELS.plate.mountingHoles:userChassisModels[spec.id]?.mountingHolesV7||[];
  group.userData={geometryRole:'authored-fabrication',revision:21,physicalTest:false,mountingHoles:structuredClone([...previous,...data.mountingHoles]),sourcePlateRevision:key==='round'?9:8};
  return group;
}

export function getWheelFabricationFilesV21(id){return WHEEL_PLATE_FILES_V21[keys[id]]||[];}

/** Nominal mechanics of the authored reader carriers, not dimensions of a
 * branded module. The purchased reference is documented separately. */
export const WHEEL_MOUNTS_V21=Object.freeze({
  tt:Object.freeze({diskRadius:.011,diskThickness:.001,diskOffsetFromInnerCase:.0032,
    diskBoreDiameter:.0056,forkGap:.003,slotWidth:.0022,slotDepth:.008,nominalWheelZ:-.01410570562,
    carrierAnchorFromMotor:.0203,carrierZ:Object.freeze([-.028,-.035]),fastenerDiameter:.002}),
  n20:Object.freeze({carrierX:.0405,carrierZ:Object.freeze([-.028,-.036]),nominalWheelX:.057,nominalWheelZ:-.0085,fastenerDiameter:.002}),
});
