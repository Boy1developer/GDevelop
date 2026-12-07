namespace gdjs {
  /** Batches compatible static 3D meshes per renderer layer and world cell. */
  export class InstanceBatcher {
    private static readonly cellSize = 6400;
    private static readonly configurationCheckInterval = 1000;
    private static _batchers = new WeakMap<
      THREE.Object3D,
      gdjs.InstanceBatcher
    >();
    private static _statisticsLayerNames: string[] = [];
    private static _geometryKeys = new WeakMap<THREE.BufferGeometry, string>();
    private static _scratchPosition = new THREE.Vector3();
    private static _scratchMatrix = new THREE.Matrix4();
    private static _scratchParentInverse = new THREE.Matrix4();
    private static _lastSceneStatistics = new WeakMap<
      gdjs.RuntimeScene,
      { batches: integer; instances: integer; timestamp: number }
    >();
    private _batches = new Map<string, gdjs.InstanceBatch>();
    private _enabled = true;
    private _renderingStateInitialized = false;
    private _configurationInitialized = false;
    private _cellSize = gdjs.InstanceBatcher.cellSize;
    private _maxInstancesPerBatch = 2048;
    private _lastConfigurationCheck = -Infinity;
    private _runtimeScene: gdjs.RuntimeScene | null = null;
    private _owners = new Map<gdjs.InstanceBatchOwner, string>();
    private _knownOwners = new Set<gdjs.InstanceBatchOwner>();
    private _geometries = new Map<string, THREE.BufferGeometry>();
    private _color = new THREE.Color();

    static getParentInverseMatrix(
      parent: THREE.Object3D | null
    ): THREE.Matrix4 {
      if (!parent) {
        return gdjs.InstanceBatcher._scratchParentInverse.identity();
      }
      return gdjs.InstanceBatcher._scratchParentInverse
        .copy(parent.matrixWorld)
        .invert();
    }

    static getCellSize(parent: THREE.Object3D | null): number {
      return parent
        ? (gdjs.InstanceBatcher._batchers.get(parent)?._cellSize ??
            gdjs.InstanceBatcher.cellSize)
        : gdjs.InstanceBatcher.cellSize;
    }

    static registerOwner(
      parent: THREE.Object3D | null,
      owner: gdjs.InstanceBatchOwner,
      mesh: THREE.Mesh
    ): boolean {
      return parent
        ? gdjs.InstanceBatcher.get(parent).register(owner, mesh)
        : false;
    }

    static unregisterOwner(
      parent: THREE.Object3D | null,
      owner: gdjs.InstanceBatchOwner
    ): void {
      if (!parent) return;
      gdjs.InstanceBatcher._batchers.get(parent)?.unregister(owner);
    }

    static refreshOwner(
      parent: THREE.Object3D | null,
      owner: gdjs.InstanceBatchOwner,
      mesh: THREE.Mesh
    ): boolean {
      if (!parent) return false;
      gdjs.InstanceBatcher._batchers.get(parent)?.unregister(owner);
      return gdjs.InstanceBatcher.get(parent).register(owner, mesh);
    }

    static flush(parent: THREE.Object3D | null): void {
      if (!parent) return;
      const batcher = gdjs.InstanceBatcher._batchers.get(parent);
      if (!batcher) return;
      const scene = batcher._runtimeScene;
      if (scene) batcher._refreshConfiguration(scene);
      batcher.flush();
    }

    static getBatchCountForScene(scene: gdjs.RuntimeScene): integer {
      gdjs.InstanceBatcher._refreshConfigurationForScene(scene);
      return gdjs.InstanceBatcher._getStatisticsForScene(scene).batches;
    }

    static getInstanceCountForScene(scene: gdjs.RuntimeScene): integer {
      gdjs.InstanceBatcher._refreshConfigurationForScene(scene);
      return gdjs.InstanceBatcher._getStatisticsForScene(scene).instances;
    }

    private static _refreshConfigurationForScene(
      scene: gdjs.RuntimeScene
    ): void {
      const layerNames = gdjs.InstanceBatcher._statisticsLayerNames;
      layerNames.length = 0;
      scene.getAllLayerNames(layerNames);
      for (const layerName of layerNames) {
        const parent = scene.getLayer(layerName).getRenderer().getThreeGroup();
        const batcher = parent && gdjs.InstanceBatcher._batchers.get(parent);
        if (batcher) batcher._refreshConfiguration(scene);
      }
    }

    private static _getStatisticsForScene(scene: gdjs.RuntimeScene): {
      batches: integer;
      instances: integer;
      timestamp: number;
    } {
      const previous = gdjs.InstanceBatcher._lastSceneStatistics.get(scene);
      const now =
        typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (previous && now - previous.timestamp < 250) return previous;
      const layerNames = gdjs.InstanceBatcher._statisticsLayerNames;
      layerNames.length = 0;
      scene.getAllLayerNames(layerNames);
      let batches = 0;
      let instances = 0;
      for (const layerName of layerNames) {
        const parent = scene.getLayer(layerName).getRenderer().getThreeGroup();
        const batcher = parent && gdjs.InstanceBatcher._batchers.get(parent);
        if (!batcher) continue;
        batches += batcher.getBatchCount();
        instances += batcher.getInstanceCount();
      }
      const statistics = { batches, instances, timestamp: now };
      gdjs.InstanceBatcher._lastSceneStatistics.set(scene, statistics);
      return statistics;
    }

    static get(parent: THREE.Object3D): gdjs.InstanceBatcher {
      let batcher = gdjs.InstanceBatcher._batchers.get(parent);
      if (!batcher) {
        batcher = new gdjs.InstanceBatcher(parent);
        gdjs.InstanceBatcher._batchers.set(parent, batcher);
      }
      return batcher;
    }

    private constructor(private _parent: THREE.Object3D) {}

    private _refreshConfiguration(
      runtimeScene: gdjs.RuntimeScene | undefined
    ): void {
      const now =
        typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (
        this._configurationInitialized &&
        now - this._lastConfigurationCheck <
          gdjs.InstanceBatcher.configurationCheckInterval
      ) {
        return;
      }
      this._lastConfigurationCheck = now;
      this._configurationInitialized = true;
      if (runtimeScene) this._runtimeScene = runtimeScene;
      const extensionProperties = this._runtimeScene?.getGame().getGameData()
        .properties.extensionProperties;
      const readNumber = (property: string, fallback: number): number => {
        const value = extensionProperties?.find(
          (entry: ExtensionProperty) =>
            entry.extension === 'Scene3D' && entry.property === property
        )?.value;
        if (value === undefined || value.trim() === '') return fallback;
        const number = Number(value);
        return Number.isFinite(number) ? number : fallback;
      };
      const enabled = extensionProperties?.find(
        (entry: ExtensionProperty) =>
          entry.extension === 'Scene3D' &&
          entry.property === 'automaticInstancing'
      )?.value;
      const nextEnabled = enabled !== 'false' && enabled !== '0';
      const cellSize = Math.max(
        256,
        Math.min(65536, readNumber('instanceChunkSize', 6400))
      );
      const maxInstancesPerBatch = Math.max(
        64,
        Math.min(8192, readNumber('maxInstancesPerBatch', 2048))
      );
      const configurationChanged =
        this._cellSize !== cellSize ||
        this._maxInstancesPerBatch !== maxInstancesPerBatch;
      const stateChanged =
        !this._renderingStateInitialized || this._enabled !== nextEnabled;
      this._cellSize = cellSize;
      this._maxInstancesPerBatch = maxInstancesPerBatch;
      this._enabled = nextEnabled;
      if (!stateChanged && !configurationChanged) return;

      const owners = Array.from(this._knownOwners);
      for (const batch of this._batches.values()) batch.dispose();
      this._batches.clear();
      this._owners.clear();
      this._renderingStateInitialized = true;
      if (!nextEnabled) {
        for (const owner of owners) {
          const object = owner as gdjs.InstanceBatchOwner & {
            get3DRendererObject?: () => THREE.Object3D;
          };
          const source = object.get3DRendererObject?.();
          if (source instanceof THREE.Mesh) {
            owner.setSourceMeshVisibleInFallback?.(true);
          }
        }
        return;
      }
      for (const owner of owners) {
        const object = owner as gdjs.InstanceBatchOwner & {
          get3DRendererObject?: () => THREE.Object3D;
        };
        const source = object.get3DRendererObject?.();
        if (!(source instanceof THREE.Mesh)) {
          this._knownOwners.delete(owner);
          owner.setInstanceBatchParent?.(null);
          continue;
        }
        if (this._enabled && this.register(owner, source)) {
          owner.setSourceMeshVisibleInFallback?.(false);
        } else if (this._enabled) {
          this._knownOwners.delete(owner);
          owner.setInstanceBatchParent?.(null);
        } else {
          owner.setSourceMeshVisibleInFallback?.(true);
        }
      }
    }

    register(owner: gdjs.InstanceBatchOwner, sourceMesh: THREE.Mesh): boolean {
      this._refreshConfiguration(owner.getRuntimeScene?.());
      if (!this._enabled) {
        this._knownOwners.add(owner);
        owner.setInstanceBatchParent?.(this._parent);
        return false;
      }
      if (owner.getInstanceBatchSlot() >= 0) return false;
      const material = sourceMesh.material;
      const hasUnsupportedTransparency = (candidate: THREE.Material) => {
        const transparentMaterial = candidate as THREE.Material & {
          opacity?: number;
        };
        return candidate.transparent && transparentMaterial.opacity !== 0;
      };
      if (
        (Array.isArray(material) &&
          material.some(hasUnsupportedTransparency)) ||
        (!Array.isArray(material) && hasUnsupportedTransparency(material))
      ) {
        this._knownOwners.delete(owner);
        owner.setInstanceBatchParent?.(null);
        return false;
      }
      if (owner.canBeInstanced?.() === false) {
        this._knownOwners.delete(owner);
        owner.setInstanceBatchParent?.(null);
        return false;
      }
      owner.setInstanceBatchParent?.(this._parent);
      if (
        sourceMesh.geometry.groups.length > 1 ||
        sourceMesh.morphTargetInfluences?.length ||
        (sourceMesh as THREE.SkinnedMesh).isSkinnedMesh
      ) {
        this._knownOwners.delete(owner);
        owner.setInstanceBatchParent?.(null);
        return false;
      }

      sourceMesh.updateMatrix();
      this._parent.updateMatrixWorld(true);
      if (sourceMesh.parent && sourceMesh.parent !== this._parent) {
        sourceMesh.updateMatrixWorld(true);
      }
      const position = gdjs.InstanceBatcher._scratchPosition
        .setFromMatrixPosition(sourceMesh.matrix)
        .applyMatrix4(this._parent.matrixWorld);
      const geometryKey = this._getGeometryKey(sourceMesh.geometry);
      const geometry = this._getBatchGeometry(geometryKey, sourceMesh.geometry);
      const materialsKey = Array.isArray(material)
        ? material.map((item) => this._getMaterialKey(item)).join(',')
        : this._getMaterialKey(material);
      const shadowKey = `${sourceMesh.castShadow ? 1 : 0}${sourceMesh.receiveShadow ? 1 : 0}`;
      const cellX = Math.floor(position.x / this._cellSize);
      const cellY = Math.floor(position.y / this._cellSize);
      const cellZ = Math.floor(position.z / this._cellSize);
      const cellKey = `${cellX},${cellY},${cellZ}`;
      const baseKey = `${geometryKey}|${materialsKey}|${shadowKey}|${cellKey}`;
      let key = baseKey;
      let batch = this._batches.get(key);
      let suffix = 0;
      while (batch && batch.count >= this._maxInstancesPerBatch) {
        key = `${baseKey}|${++suffix}`;
        batch = this._batches.get(key);
      }
      if (!batch) {
        batch = new gdjs.InstanceBatch(
          this._parent,
          geometry,
          material,
          (owner) => this._owners.delete(owner),
          () => this._batches.delete(key),
          Math.min(64, this._maxInstancesPerBatch)
        );
        batch.mesh.castShadow = sourceMesh.castShadow;
        batch.mesh.receiveShadow = sourceMesh.receiveShadow;
        this._batches.set(key, batch);
      }
      this._color.setRGB(1, 1, 1);
      gdjs.InstanceBatcher._scratchMatrix.copy(sourceMesh.matrix);
      if (sourceMesh.parent && sourceMesh.parent !== this._parent) {
        gdjs.InstanceBatcher._scratchMatrix
          .copy(sourceMesh.matrixWorld)
          .premultiply(
            gdjs.InstanceBatcher.getParentInverseMatrix(this._parent)
          );
      }
      const runtimeObject = (sourceMesh as any).gdjsRuntimeObject;
      if (runtimeObject instanceof gdjs.Model3DRuntimeObject) {
        sourceMesh.updateMatrixWorld(true);
        gdjs.InstanceBatcher._scratchMatrix.copy(sourceMesh.matrixWorld);
        gdjs.InstanceBatcher._scratchMatrix.premultiply(
          gdjs.InstanceBatcher.getParentInverseMatrix(this._parent)
        );
      }
      batch.add(owner, gdjs.InstanceBatcher._scratchMatrix, this._color);
      this._owners.set(owner, key);
      owner.setInstanceBatchKey?.(key);
      owner.setInstanceBatchCell?.(cellKey);
      return true;
    }

    unregister(owner: gdjs.InstanceBatchOwner): void {
      const key = this._owners.get(owner);
      this._owners.delete(owner);
      owner.setInstanceBatchParent?.(null);
      if (!key) {
        this._knownOwners.delete(owner);
        return;
      }
      const batch = this._batches.get(key);
      if (!batch) {
        this._knownOwners.delete(owner);
        return;
      }
      this._knownOwners.delete(owner);
      const slot = owner.getInstanceBatchSlot();
      batch.remove(slot);
    }

    flush(): void {
      for (const batch of this._batches.values()) batch.flush();
    }

    getBatchCount(): integer {
      return this._batches.size;
    }

    getInstanceCount(): integer {
      let count = 0;
      for (const batch of this._batches.values()) count += batch.count;
      return count;
    }

    private _getBatchGeometryKey(geometry: THREE.BufferGeometry): string {
      const attributeNames = Object.keys(geometry.attributes).sort();
      if (!geometry.getAttribute('position')) return geometry.uuid;
      let hash = 2166136261;
      const hashArray = (array: ArrayLike<number>) => {
        for (let i = 0; i < array.length; i++) {
          hash ^= Math.round(array[i] * 100000);
          hash = Math.imul(hash, 16777619);
        }
      };
      for (const name of attributeNames) {
        const attribute = geometry.getAttribute(name);
        hash ^= name.length + attribute.itemSize + attribute.count;
        hash = Math.imul(hash, 16777619);
        hashArray(attribute.array as ArrayLike<number>);
      }
      for (const group of geometry.groups) {
        hash ^= group.start + group.count + (group.materialIndex || 0);
        hash = Math.imul(hash, 16777619);
      }
      const index = geometry.getIndex();
      if (index) hashArray(index.array as ArrayLike<number>);
      return `${attributeNames.join(',')}:${hash >>> 0}`;
    }

    private _getGeometryKey(geometry: THREE.BufferGeometry): string {
      let key = gdjs.InstanceBatcher._geometryKeys.get(geometry);
      if (!key) {
        key = this._getBatchGeometryKey(geometry);
        gdjs.InstanceBatcher._geometryKeys.set(geometry, key);
      }
      return key;
    }

    private _getMaterialKey(material: THREE.Material): string {
      const parameters = material as THREE.Material & {
        color?: THREE.Color;
        map?: THREE.Texture | null;
        alphaMap?: THREE.Texture | null;
        emissive?: THREE.Color;
        emissiveMap?: THREE.Texture | null;
        roughness?: number;
        metalness?: number;
      };
      return [
        material.type,
        parameters.color?.getHexString() || '',
        parameters.map?.uuid || '',
        parameters.alphaMap?.uuid || '',
        parameters.emissive?.getHexString() || '',
        parameters.emissiveMap?.uuid || '',
        parameters.map?.wrapS ?? '',
        parameters.map?.wrapT ?? '',
        parameters.map?.repeat.x ?? '',
        parameters.map?.repeat.y ?? '',
        parameters.map?.offset.x ?? '',
        parameters.map?.offset.y ?? '',
        parameters.map?.rotation ?? '',
        parameters.roughness ?? '',
        parameters.metalness ?? '',
        material.side,
        material.transparent,
        material.opacity,
        material.alphaTest,
        material.depthTest,
        material.depthWrite,
        material.vertexColors,
        JSON.stringify(
          Object.entries(material)
            .filter(([key, value]) => key === 'defines' && value)
            .map(([, value]) => value)
        ),
      ].join('|');
    }

    private _getBatchGeometry(
      key: string,
      sourceGeometry: THREE.BufferGeometry
    ): THREE.BufferGeometry {
      let geometry = this._geometries.get(key);
      if (geometry) return geometry;
      geometry = sourceGeometry.clone();
      this._geometries.set(key, geometry);
      return geometry;
    }
  }

  export interface InstanceBatchOwner {
    setInstanceBatch(batch: gdjs.InstanceBatch | null, slot: integer): void;
    getInstanceBatchSlot(): integer;
    canBeInstanced?(): boolean;
    getRuntimeScene?(): gdjs.RuntimeScene;
    setInstanceBatchKey?(key: string | null): void;
    setInstanceBatchCell?(cell: string | null): void;
    setInstanceBatchParent?(parent: THREE.Object3D | null): void;
    restoreSourceMeshFromInstanceBatch?(): void;
    setSourceMeshVisibleInFallback?(visible: boolean): void;
  }
}
