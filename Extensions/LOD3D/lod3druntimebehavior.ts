namespace gdjs {
  enum LODLevel {
    High = 0,
    Medium = 1,
    Low = 2,
    Hidden = 3,
  }
  export const getLOD3DLevel = (
    distance: number,
    cull: number,
    low: number,
    medium: number
  ): number => {
    if (cull > 0 && distance >= cull) return LODLevel.Hidden;
    if (low > 0 && distance >= low) return LODLevel.Low;
    if (medium > 0 && distance >= medium) return LODLevel.Medium;
    return LODLevel.High;
  };
  export const shouldLOD3DObjectSleep = (
    distance: number,
    asleep: boolean,
    sleepDistance: number,
    margin: number,
    enabled: boolean
  ): boolean => {
    if (!enabled || sleepDistance <= 0) return false;
    return asleep
      ? distance >=
          sleepDistance * (1 - Math.min(90, Math.max(0, margin)) / 100)
      : distance >= sleepDistance;
  };
  export const canLOD3DSwitchState = (
    switchesThisFrame: number,
    maxPerFrame: number
  ): boolean => maxPerFrame === 0 || switchesThisFrame < maxPerFrame;
  type MeshRecord = { mesh: THREE.Mesh; original: THREE.BufferGeometry };
  type SimplifyCache = {
    values: Map<string, THREE.BufferGeometry | null>;
    owned: Set<THREE.BufferGeometry>;
  };
  type SceneManager = {
    frame: number;
    builds: number;
    switches: number;
    caches: WeakMap<THREE.BufferGeometry, SimplifyCache>;
    owned: Set<THREE.BufferGeometry>;
  };
  const managers = new WeakMap<gdjs.RuntimeScene, SceneManager>();
  const finite = (value: unknown, fallback: number): number => {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  };
  const managerFor = (scene: gdjs.RuntimeScene): SceneManager => {
    let manager = managers.get(scene);
    if (manager) return manager;
    manager = {
      frame: -1,
      builds: 0,
      switches: 0,
      caches: new WeakMap(),
      owned: new Set(),
    };
    managers.set(scene, manager);
    gdjs.registerRuntimeSceneUnloadedCallback((unloadedScene) => {
      if (unloadedScene !== scene) return;
      manager!.owned.forEach((geometry) => geometry.dispose());
      manager!.owned.clear();
      managers.delete(scene);
    });
    return manager;
  };

  /** Vertex clustering simplifier. Skinned, grouped, colored, morph-target and tiny meshes are deliberately skipped. */
  const simplify = (
    source: THREE.BufferGeometry,
    ratio: number,
    manager: SceneManager
  ): THREE.BufferGeometry | null => {
    if (ratio >= 0.999) return null;
    let cache = manager.caches.get(source);
    if (!cache) {
      cache = { values: new Map(), owned: new Set() };
      manager.caches.set(source, cache);
    }
    const key = ratio.toFixed(3);
    if (cache.values.has(key)) return cache.values.get(key)!;
    const pos = source.getAttribute('position');
    if (
      !pos ||
      pos.count < 12 ||
      source.getAttribute('color') ||
      source.groups.length > 1 ||
      Object.keys(source.morphAttributes).length
    ) {
      cache.values.set(key, null);
      return null;
    }
    const index = source.getIndex();
    const triCount = Math.floor((index ? index.count : pos.count) / 3);
    if (triCount < 4) {
      cache.values.set(key, null);
      return null;
    }
    source.computeBoundingBox();
    const box = source.boundingBox!;
    const diagonal = Math.max(box.max.distanceTo(box.min), 1e-5);
    const target = Math.max(1, Math.floor(triCount * ratio));
    const triVertex = (i: number): number => (index ? index.getX(i) : i);
    const build = (cell: number): THREE.BufferGeometry | null => {
      const buckets = new Map<string, number>();
      const sums: number[][] = [];
      const counts: number[] = [];
      const normals = source.getAttribute('normal');
      const uvs = source.getAttribute('uv');
      const normalSums: number[][] = [];
      const uvSums: number[][] = [];
      const remap = new Uint32Array(pos.count);
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i),
          y = pos.getY(i),
          z = pos.getZ(i);
        const bucketKey = `${Math.floor((x - box.min.x) / cell)},${Math.floor((y - box.min.y) / cell)},${Math.floor((z - box.min.z) / cell)}`;
        let id = buckets.get(bucketKey);
        if (id === undefined) {
          id = sums.length;
          buckets.set(bucketKey, id);
          sums.push([0, 0, 0]);
          counts.push(0);
          normalSums.push([0, 0, 0]);
          uvSums.push([0, 0]);
        }
        remap[i] = id;
        sums[id][0] += x;
        sums[id][1] += y;
        sums[id][2] += z;
        counts[id]++;
        if (normals) {
          normalSums[id][0] += normals.getX(i);
          normalSums[id][1] += normals.getY(i);
          normalSums[id][2] += normals.getZ(i);
        }
        if (uvs) {
          uvSums[id][0] += uvs.getX(i);
          uvSums[id][1] += uvs.getY(i);
        }
      }
      const triangles: number[] = [];
      for (let t = 0; t < triCount; t++) {
        const a = remap[triVertex(t * 3)],
          b = remap[triVertex(t * 3 + 1)],
          c = remap[triVertex(t * 3 + 2)];
        if (a !== b && b !== c && a !== c) triangles.push(a, b, c);
      }
      if (triangles.length < 3) return null;
      const vertices = sums.length;
      const p = new Float32Array(vertices * 3),
        n = normals ? new Float32Array(vertices * 3) : null,
        uv = uvs ? new Float32Array(vertices * 2) : null;
      for (let i = 0; i < vertices; i++) {
        const count = counts[i],
          offset = i * 3;
        p[offset] = sums[i][0] / count;
        p[offset + 1] = sums[i][1] / count;
        p[offset + 2] = sums[i][2] / count;
        if (n) {
          let x = normalSums[i][0],
            y = normalSums[i][1],
            z = normalSums[i][2],
            l = Math.hypot(x, y, z) || 1;
          n[offset] = x / l;
          n[offset + 1] = y / l;
          n[offset + 2] = z / l;
        }
        if (uv) {
          uv[i * 2] = uvSums[i][0] / count;
          uv[i * 2 + 1] = uvSums[i][1] / count;
        }
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(p, 3));
      if (n) geometry.setAttribute('normal', new THREE.BufferAttribute(n, 3));
      if (uv) geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geometry.setIndex(triangles);
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      return geometry;
    };
    let low = diagonal / 4096,
      high = diagonal,
      result: THREE.BufferGeometry | null = null;
    for (let i = 0; i < 12; i++) {
      const mid = (low + high) / 2,
        candidate = build(mid);
      const count =
        candidate?.getIndex()?.count ??
        candidate?.getAttribute('position').count ??
        0;
      if (candidate && count / 3 >= target) low = mid;
      else {
        if (candidate) candidate.dispose();
        high = mid;
      }
    }
    result = build(high);
    if (result) {
      cache.owned.add(result);
      manager.owned.add(result);
    }
    cache.values.set(key, result);
    return result;
  };

  /** @category Behaviors > LOD 3D */
  export class LODRuntimeBehavior extends gdjs.RuntimeBehavior {
    private _mediumDistance = 500;
    private _lowDistance = 1500;
    private _cullDistance = 0;
    private _mediumQuality = 50;
    private _lowQuality = 15;
    private _checkInterval = 0.1;
    private _referenceObject = '';
    private _cameraLayer = '';
    private _use2DDistance = false;
    private _pausePhysics = false;
    private _pauseBehaviors = false;
    private _sleepDistance = 0;
    private _sleepMargin = 10;
    private _maxWakesPerFrame = 2;
    private timer = 0;
    private firstCheck = true;
    private distance = 0;
    private level: LODLevel = LODLevel.High;
    private meshes: MeshRecord[] | null = null;
    private hiddenByLOD = false;
    private asleep = false;
    private pausedBehaviors: string[] = [];
    private physicsVelocity: number[] | null = null;
    private jitter = 0;
    constructor(
      instanceContainer: gdjs.RuntimeInstanceContainer,
      data: any,
      owner: gdjs.RuntimeObject
    ) {
      super(instanceContainer, data, owner);
      this.readData(data);
      this.jitter = ((Math.abs(Number(owner.id) || 0) % 1000) / 1000) * 0.5;
    }
    updateFromBehaviorData(oldData: BehaviorData, data: BehaviorData): boolean {
      super.updateFromBehaviorData(oldData, data);
      this.readData(data);
      return true;
    }
    private readData(data: BehaviorData): void {
      const d = data as any;
      this._mediumDistance = Math.max(0, finite(d.MediumDistance, 500));
      this._lowDistance = Math.max(0, finite(d.LowDistance, 1500));
      this._cullDistance = Math.max(0, finite(d.CullDistance, 0));
      this._mediumQuality = Math.min(
        100,
        Math.max(1, finite(d.MediumQuality, 50))
      );
      this._lowQuality = Math.min(100, Math.max(1, finite(d.LowQuality, 15)));
      this._checkInterval = Math.max(0, finite(d.CheckInterval, 0.1));
      this._referenceObject = String(d.ReferenceObject || '');
      this._cameraLayer = String(d.CameraLayer || '');
      this._use2DDistance =
        d.Use2DDistance === true || d.Use2DDistance === 'true';
      this._pausePhysics = d.PausePhysics === true || d.PausePhysics === 'true';
      this._pauseBehaviors =
        d.PauseBehaviors === true || d.PauseBehaviors === 'true';
      this._sleepDistance = Math.max(0, finite(d.SleepDistance, 0));
      this._sleepMargin = Math.min(90, Math.max(0, finite(d.SleepMargin, 10)));
      this._maxWakesPerFrame = Math.max(
        0,
        Math.floor(finite(d.MaxWakesPerFrame, 2))
      );
    }
    applyBehaviorOverriding(overriding: BehaviorData): boolean {
      this.readData({
        ...this.getCurrentData(),
        ...overriding,
      } as BehaviorData);
      return true;
    }
    private getCurrentData(): any {
      return {
        MediumDistance: this._mediumDistance,
        LowDistance: this._lowDistance,
        CullDistance: this._cullDistance,
        MediumQuality: this._mediumQuality,
        LowQuality: this._lowQuality,
        CheckInterval: this._checkInterval,
        ReferenceObject: this._referenceObject,
        CameraLayer: this._cameraLayer,
        Use2DDistance: this._use2DDistance,
        PausePhysics: this._pausePhysics,
        PauseBehaviors: this._pauseBehaviors,
        SleepDistance: this._sleepDistance,
        SleepMargin: this._sleepMargin,
        MaxWakesPerFrame: this._maxWakesPerFrame,
      };
    }
    refresh(): void {
      this.timer = 0;
      this.firstCheck = true;
    }
    isShown(): boolean {
      return this.level !== LODLevel.Hidden;
    }
    isAsleep(): boolean {
      return this.asleep;
    }
    getDistance(): number {
      return this.distance;
    }
    getLevel(): number {
      return this.level;
    }
    private collectMeshes(): MeshRecord[] | null {
      const root = (this.owner as any).get3DRendererObject?.();
      if (!root?.traverse) return null;
      const meshes: MeshRecord[] = [];
      root.traverse((node: any) => {
        if (
          node.isMesh &&
          !node.isSkinnedMesh &&
          node.geometry?.getAttribute('position')
        )
          meshes.push({ mesh: node, original: node.geometry });
      });
      return meshes.length ? meshes : null;
    }
    private center(object: any): [number, number, number] {
      return [
        finite(object.getCenterXInScene?.(), finite(object.getX?.(), 0)),
        finite(object.getCenterYInScene?.(), finite(object.getY?.(), 0)),
        finite(
          object.getCenterZInScene?.(),
          finite(object.getZ?.(), 0) + finite(object.getDepth?.(), 0) / 2
        ),
      ];
    }
    private sleep(want: boolean): void {
      if (want === this.asleep) return;
      const behaviors = (this.owner as any).getBehaviors?.() as
        | gdjs.RuntimeBehavior[]
        | undefined;
      if (want) {
        this.pausedBehaviors = [];
        if (this._pausePhysics)
          for (const behavior of behaviors || [])
            if (
              behavior.type === 'Physics3D::Physics3DBehavior' &&
              (behavior as any).bodyType === 'Dynamic' &&
              behavior.activated()
            ) {
              const b: any = behavior;
              if (!b.isDynamic?.()) continue;
              this.physicsVelocity = [
                b.getLinearVelocityX?.() || 0,
                b.getLinearVelocityY?.() || 0,
                b.getLinearVelocityZ?.() || 0,
                b.getAngularVelocityX?.() || 0,
                b.getAngularVelocityY?.() || 0,
                b.getAngularVelocityZ?.() || 0,
              ];
              behavior.activate(false);
              break;
            }
        if (this._pauseBehaviors)
          for (const behavior of behaviors || [])
            if (
              behavior !== this &&
              behavior.type !== 'Physics3D::Physics3DBehavior' &&
              behavior.activated()
            ) {
              this.pausedBehaviors.push(behavior.name);
              behavior.activate(false);
            }
      } else {
        for (const name of this.pausedBehaviors)
          this.owner.activateBehavior(name, true);
        this.pausedBehaviors = [];
        if (this.physicsVelocity)
          for (const behavior of behaviors || [])
            if (behavior.type === 'Physics3D::Physics3DBehavior') {
              const b: any = behavior;
              behavior.activate(true);
              b.setLinearVelocityX?.(this.physicsVelocity[0]);
              b.setLinearVelocityY?.(this.physicsVelocity[1]);
              b.setLinearVelocityZ?.(this.physicsVelocity[2]);
              b.setAngularVelocityX?.(this.physicsVelocity[3]);
              b.setAngularVelocityY?.(this.physicsVelocity[4]);
              b.setAngularVelocityZ?.(this.physicsVelocity[5]);
              break;
            }
        this.physicsVelocity = null;
      }
      this.asleep = want;
    }
    doStepPostEvents(instanceContainer: gdjs.RuntimeInstanceContainer): void {
      const delta = this.owner.getElapsedTime() / 1000;
      if (!this.firstCheck) {
        this.timer -= delta;
        if (this.timer > 0) return;
      }
      this.firstCheck = false;
      this.timer = this._checkInterval * (0.75 + this.jitter);
      if (!this.meshes) this.meshes = this.collectMeshes();
      let ref: [number, number, number] | null = null;
      if (this._referenceObject) {
        const objects = instanceContainer.getObjects(this._referenceObject);
        if (objects.length) ref = this.center(objects[0]);
      }
      if (!ref) {
        try {
          const layer = instanceContainer.getLayer(this._cameraLayer);
          ref = [
            layer.getCameraX(),
            layer.getCameraY(),
            layer.getCameraZ(null, 0),
          ];
        } catch {
          ref = [0, 0, 0];
        }
      }
      const me = this.center(this.owner),
        dx = me[0] - ref[0],
        dy = me[1] - ref[1],
        dz = this._use2DDistance ? 0 : me[2] - ref[2];
      this.distance = Math.hypot(dx, dy, dz);
      const sleepD =
        this._sleepDistance > 0 ? this._sleepDistance : this._cullDistance;
      const scene = instanceContainer.getScene();
      const manager = managerFor(scene);
      const frame = scene.getTimeManager().getTimeFromStart();
      if (manager.frame !== frame) {
        manager.frame = frame;
        manager.builds = 0;
        manager.switches = 0;
      }
      if (this._pausePhysics || this._pauseBehaviors || this.asleep) {
        const shouldSleep = shouldLOD3DObjectSleep(
          this.distance,
          this.asleep,
          sleepD,
          this._sleepMargin,
          this._pausePhysics || this._pauseBehaviors
        );
        if (
          shouldSleep !== this.asleep &&
          !canLOD3DSwitchState(manager.switches, this._maxWakesPerFrame)
        ) {
          this.timer = 0;
        } else if (shouldSleep !== this.asleep) {
          this.sleep(shouldSleep);
          manager.switches++;
        }
      }
      const next = getLOD3DLevel(
        this.distance,
        this._cullDistance,
        this._lowDistance,
        this._mediumDistance
      ) as LODLevel;
      if (next === LODLevel.Hidden) {
        if (!this.hiddenByLOD) {
          if (this.owner.isVisible()) {
            this.owner.hide(true);
            this.hiddenByLOD = true;
          }
        }
        this.level = next;
        return;
      }
      if (this.hiddenByLOD) {
        this.owner.hide(false);
        this.hiddenByLOD = false;
      }
      if (!this.meshes) {
        this.level = next;
        return;
      }
      if (next === this.level) return;
      const ratio =
        next === LODLevel.Medium
          ? this._mediumQuality / 100
          : next === LODLevel.Low
            ? this._lowQuality / 100
            : 1;
      const missing =
        ratio >= 0.999
          ? 0
          : this.meshes.filter(
              (m) =>
                !manager.caches.get(m.original)?.values.has(ratio.toFixed(3))
            ).length;
      if (missing > 0 && manager.builds + missing > 1) {
        this.timer = 0;
        return;
      }
      manager.builds += missing;
      const renderer = (this.owner as any).getRenderer?.();
      const root = renderer?.get3DRendererObject?.();
      const wasBatched = !!renderer?.getInstanceBatch?.();
      if (wasBatched) renderer.removeFromInstanceBatch(true);
      for (const record of this.meshes) {
        record.mesh.geometry =
          next === LODLevel.High
            ? record.original
            : simplify(record.original, ratio, manager) || record.original;
      }
      if (root) {
        root.updateMatrixWorld(true);
        root.traverse((node: any) => {
          if (node.isMesh) node.updateMatrix();
        });
      }
      if (wasBatched) renderer.tryAddToInstanceBatch?.();
      this.level = next;
    }
    onDeActivate(): void {
      this.restore();
    }
    onDestroy(): void {
      this.restore();
      this.meshes = null;
      this.pausedBehaviors = [];
    }
    private restore(): void {
      const renderer = (this.owner as any).getRenderer?.();
      const wasBatched = !!renderer?.getInstanceBatch?.();
      if (wasBatched) renderer.removeFromInstanceBatch(true);
      for (const m of this.meshes || []) m.mesh.geometry = m.original;
      if (wasBatched) renderer.tryAddToInstanceBatch?.();
      if (this.hiddenByLOD) this.owner.hide(false);
      this.hiddenByLOD = false;
      if (this.asleep) this.sleep(false);
      this.level = LODLevel.High;
    }
  }
  gdjs.registerBehavior('LOD3D::LODBehavior', LODRuntimeBehavior);
}
