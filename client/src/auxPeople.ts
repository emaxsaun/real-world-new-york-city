import * as THREE from "three";
import { createCharacterMaterial, type SkinnedCharacter } from "./characterModel";
import { PALETTE_SLOTS } from "./characterLod";

// Auxiliary people retain their own skeletons and interaction state. At
// street distance their identical meshes share a draw, with the pose and
// palette addressed by an instance slot. Close people use the original meshes.
const CAP = 512;
type Entry = {
  character: SkinnedCharacter;
  slot: number;
  bare: number;
  shorts: number;
  pooled: boolean;
  detachedAt: number;
};
type Batch = {
  mesh: THREE.InstancedMesh;
  slots: THREE.InstancedBufferAttribute;
  flags: THREE.InstancedBufferAttribute;
};

export class AuxiliaryPeople {
  private entries = new Set<Entry>();
  private free = Array.from({ length: CAP }, (_, i) => CAP - 1 - i);
  private batches = new Map<THREE.BufferGeometry, Batch>();
  private bones: THREE.DataTexture | null = null;
  private palette: THREE.DataTexture | null = null;
  private material: THREE.MeshStandardMaterial | null = null;
  private boneCount = 0;
  private inv = new THREE.Matrix4();
  private mat = new THREE.Matrix4();
  private frustum = new THREE.Frustum();
  private projection = new THREE.Matrix4();
  private sphere = new THREE.Sphere(new THREE.Vector3(), 2.8);
  private lastPose = -Infinity;

  private sceneAuto: boolean;
  private matrixAuto: boolean;
  constructor(private scene: THREE.Scene, private atlas: THREE.Texture,
    private env: THREE.Texture | null) {
    this.sceneAuto = scene.matrixWorldAutoUpdate;
    this.matrixAuto = scene.matrixAutoUpdate;
    // The scene root is the identity. Update its descendants once before
    // preparing instances instead of again in every renderer pass.
    scene.matrixAutoUpdate = false;
    scene.matrixWorldAutoUpdate = false;
  }

  private init(count: number) {
    this.boneCount = count;
    const texture = (width: number) => {
      const t = new THREE.DataTexture(new Float32Array(width * CAP * 4),
        width, CAP, THREE.RGBAFormat, THREE.FloatType);
      t.minFilter = t.magFilter = THREE.NearestFilter;
      t.generateMipmaps = false;
      return t;
    };
    const bones = this.bones = texture(count * 4);
    const palette = this.palette = texture(PALETTE_SLOTS.length);
    const mat = this.material = createCharacterMaterial(this.atlas, this.env).material;
    const compile = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader, renderer) => {
      compile.call(mat, shader, renderer);
      shader.uniforms.uPeopleBones = { value: bones };
      shader.uniforms.uPeoplePalette = { value: palette };
      shader.vertexShader = shader.vertexShader
        .replace("uniform vec3 uCharacterPalette[" + PALETTE_SLOTS.length + "];", "")
        .replace("uniform float uCharacterBareArms;", "attribute vec2 aPersonFlags;\n#define uCharacterBareArms aPersonFlags.x")
        .replace("uniform float uCharacterShorts;", "#define uCharacterShorts aPersonFlags.y")
        .replace("uCharacterPalette[int(aPalette + 0.5)]",
          "texelFetch(uPeoplePalette, ivec2(int(aPalette + 0.5), int(aPersonSlot + 0.5)), 0).rgb")
        .replace("#include <common>", `#include <common>
          attribute float aPersonSlot;
          attribute vec4 skinIndex;
          attribute vec4 skinWeight;
          uniform sampler2D uPeopleBones;
          uniform sampler2D uPeoplePalette;
          mat4 personBone(float i) {
            int x = int(i + 0.5) * 4;
            int y = int(aPersonSlot + 0.5);
            return mat4(texelFetch(uPeopleBones, ivec2(x, y), 0),
              texelFetch(uPeopleBones, ivec2(x+1, y), 0),
              texelFetch(uPeopleBones, ivec2(x+2, y), 0),
              texelFetch(uPeopleBones, ivec2(x+3, y), 0));
          }
          mat4 personSkin() {
            return personBone(skinIndex.x) * skinWeight.x
              + personBone(skinIndex.y) * skinWeight.y
              + personBone(skinIndex.z) * skinWeight.z
              + personBone(skinIndex.w) * skinWeight.w;
          }`)
        .replace("#include <beginnormal_vertex>",
          "#include <beginnormal_vertex>\n objectNormal = mat3(personSkin()) * objectNormal;")
        .replace("#include <begin_vertex>",
          "#include <begin_vertex>\n transformed = (personSkin() * vec4(position, 1.0)).xyz;");
    };
    mat.customProgramCacheKey = () => "auxiliary-people-skin-v1";
  }

  register(character: SkinnedCharacter, bare: boolean, shorts: boolean) {
    if (!this.bones) this.init(character.skeleton.bones.length);
    const slot = this.free.pop();
    if (slot == null || character.skeleton.bones.length !== this.boneCount) {
      if (slot != null) this.free.push(slot);
      return;
    }
    const entry = { character, slot, bare: +bare, shorts: +shorts,
      pooled: false, detachedAt: 0 };
    this.entries.add(entry);
    const data = this.palette!.image.data as Float32Array;
    character.palette.paletteColors().forEach((c, i) => {
      const at = (slot * PALETTE_SLOTS.length + i) * 4;
      data[at] = c.r; data[at+1] = c.g; data[at+2] = c.b; data[at+3] = 1;
    });
    this.palette!.needsUpdate = true;
    this.lastPose = -Infinity;
  }

  private batch(source: THREE.BufferGeometry): Batch {
    let batch = this.batches.get(source);
    if (batch) return batch;
    const geo = new THREE.BufferGeometry();
    geo.setIndex(source.index);
    for (const name of Object.keys(source.attributes)) geo.setAttribute(name, source.attributes[name]!);
    const slots = new THREE.InstancedBufferAttribute(new Float32Array(CAP), 1);
    const flags = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 2), 2);
    geo.setAttribute("aPersonSlot", slots);
    geo.setAttribute("aPersonFlags", flags);
    const mesh = new THREE.InstancedMesh(geo, this.material!, CAP);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.count = 0;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(mesh);
    batch = { mesh, slots, flags };
    this.batches.set(source, batch);
    return batch;
  }

  update(camera: THREE.Camera, now: number) {
    if (!this.bones) return;
    // Frozen tile roots already have world matrices. Recursing through
    // their thousands of descendants every frame defeats the freeze even
    // when every local matrix is static. The scene root is identity.
    for (const child of this.scene.children) {
      if (child.matrixWorldAutoUpdate) child.updateMatrixWorld();
    }
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.projection.multiplyMatrices(
      camera.projectionMatrix, camera.matrixWorldInverse));
    for (const b of this.batches.values()) b.mesh.count = 0;
    const poseDue = now - this.lastPose >= 66;
    let changed = false;
    for (const entry of this.entries) {
      const c = entry.character, root = c.group;
      let parent: THREE.Object3D | null = root;
      let visible = true;
      while (parent && parent !== this.scene) {
        if (!parent.visible) visible = false;
        parent = parent.parent;
      }
      if (!parent) {
        if (!entry.detachedAt) entry.detachedAt = now;
        if (now - entry.detachedAt > 5000) {
          for (const m of [c.body, c.hair, c.face]) m.layers.set(0);
          this.entries.delete(entry); this.free.push(entry.slot);
        }
        continue;
      }
      entry.detachedAt = 0;
      this.sphere.center.setFromMatrixPosition(root.matrixWorld);
      const far = this.sphere.center.distanceToSquared(camera.position) > 35 * 35;
      const pooled = far || !visible;
      for (const m of [c.body, c.hair, c.face]) m.layers.set(pooled ? 31 : 0);
      if (!pooled || !visible || !this.frustum.intersectsSphere(this.sphere)) {
        entry.pooled = pooled;
        continue;
      }
      if (poseDue || !entry.pooled) {
        this.inv.copy(root.matrixWorld).invert();
        const data = this.bones.image.data as Float32Array;
        for (let i = 0; i < this.boneCount; i++) {
          this.mat.multiplyMatrices(this.inv, c.skeleton.bones[i]!.matrixWorld)
            .multiply(c.skeleton.boneInverses[i]!).multiply(c.body.bindMatrix);
          this.mat.toArray(data, (entry.slot * this.boneCount + i) * 16);
        }
        changed = true;
      }
      entry.pooled = true;
      for (const source of [c.body, c.hair, c.face]) {
        if (!source.visible) continue;
        const b = this.batch(source.geometry), i = b.mesh.count++;
        b.mesh.setMatrixAt(i, root.matrixWorld);
        b.slots.setX(i, entry.slot);
        b.flags.setXY(i, entry.bare, entry.shorts);
      }
    }
    if (poseDue) this.lastPose = now;
    if (changed) this.bones.needsUpdate = true;
    for (const b of this.batches.values()) {
      b.mesh.instanceMatrix.needsUpdate = true;
      b.slots.needsUpdate = true; b.flags.needsUpdate = true;
    }
  }

  dispose() {
    this.scene.matrixWorldAutoUpdate = this.sceneAuto;
    this.scene.matrixAutoUpdate = this.matrixAuto;
    for (const b of this.batches.values()) {
      this.scene.remove(b.mesh); b.mesh.geometry.dispose(); b.mesh.dispose();
    }
    this.material?.dispose(); this.bones?.dispose(); this.palette?.dispose();
    this.entries.clear(); this.batches.clear();
  }
}
