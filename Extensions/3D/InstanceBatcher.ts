namespace gdjs {
  /** Batches compatible static 3D meshes per renderer layer and world cell. */
  export class InstanceBatcher {
    private static readonly cellSize = 6400;
    private static _batchers = new WeakMap<
      THREE.Object3D,
      gdjs.InstanceBatcher
    >();
    private _batches = new Map<string, gdjs.InstanceBatch>();
    private _owners = new Map<gdjs.InstanceBatchOwner, string>();
    private _geometries = new Map<string, THREE.BufferGeometry>();
    private _color = new THREE.Color();

    static flush(parent: THREE.Object3D | null): void {
      if (!parent) return;
      const batcher = gdjs.InstanceBatcher._batchers.get(parent);
      if (batcher) batcher.flush();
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

    register(owner: gdjs.InstanceBatchOwner, sourceMesh: THREE.Mesh): boolean {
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
        return false;
      }
      if (
        (
          owner as gdjs.InstanceBatchOwner & { canBeInstanced?: () => boolean }
        ).canBeInstanced?.() === false
      ) {
        return false;
      }

      const geometryKey = this._getGeometryKey(sourceMesh.geometry);
      const geometry = this._getBatchGeometry(geometryKey, sourceMesh.geometry);
      const materialsKey = Array.isArray(material)
        ? material.map((item) => item.uuid).join(',')
        : material.uuid;
      const shadowKey = `${sourceMesh.castShadow ? 1 : 0}${sourceMesh.receiveShadow ? 1 : 0}`;
      const position = sourceMesh.position;
      const cellX = Math.floor(position.x / gdjs.InstanceBatcher.cellSize);
      const cellY = Math.floor(position.y / gdjs.InstanceBatcher.cellSize);
      const cellZ = Math.floor(position.z / gdjs.InstanceBatcher.cellSize);
      const key = `${geometryKey}|${materialsKey}|${shadowKey}|${cellX},${cellY},${cellZ}`;
      let batch = this._batches.get(key);
      if (!batch) {
        batch = new gdjs.InstanceBatch(
          this._parent,
          geometry,
          material,
          (owner) => this._owners.delete(owner),
          () => this._batches.delete(key),
          64
        );
        batch.mesh.castShadow = sourceMesh.castShadow;
        batch.mesh.receiveShadow = sourceMesh.receiveShadow;
        this._batches.set(key, batch);
      }
      sourceMesh.updateMatrix();
      this._readInstanceColor(sourceMesh.geometry, this._color);
      batch.add(owner, sourceMesh.matrix, this._color);
      this._owners.set(owner, key);
      return true;
    }

    unregister(owner: gdjs.InstanceBatchOwner): void {
      const key = this._owners.get(owner);
      if (!key) return;
      const batch = this._batches.get(key);
      this._owners.delete(owner);
      if (!batch) return;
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
      const position = geometry.getAttribute('position');
      const uv = geometry.getAttribute('uv');
      if (!position || !uv) return geometry.uuid;
      let hash = 2166136261;
      const hashAttribute = (
        attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute
      ) => {
        const array = attribute.array as ArrayLike<number>;
        for (let i = 0; i < array.length; i++) {
          hash ^= Math.round(array[i] * 100000);
          hash = Math.imul(hash, 16777619);
        }
      };
      hashAttribute(position);
      hashAttribute(uv);
      return `${position.count}:${uv.count}:${hash >>> 0}`;
    }

    private _getGeometryKey(geometry: THREE.BufferGeometry): string {
      return this._getBatchGeometryKey(geometry);
    }

    private _getBatchGeometry(
      key: string,
      sourceGeometry: THREE.BufferGeometry
    ): THREE.BufferGeometry {
      let geometry = this._geometries.get(key);
      if (geometry) return geometry;
      geometry = sourceGeometry.clone();
      const colors = geometry.getAttribute('color');
      if (colors) {
        const whiteColors = new Float32Array(colors.count * 3);
        whiteColors.fill(1);
        geometry.setAttribute(
          'color',
          new THREE.BufferAttribute(whiteColors, 3)
        );
      }
      this._geometries.set(key, geometry);
      return geometry;
    }

    private _readInstanceColor(
      geometry: THREE.BufferGeometry,
      color: THREE.Color
    ): void {
      const colors = geometry.getAttribute('color');
      if (colors && colors.count) {
        color.setRGB(colors.getX(0), colors.getY(0), colors.getZ(0));
      } else {
        color.setRGB(1, 1, 1);
      }
    }
  }

  export interface InstanceBatchOwner {
    setInstanceBatch(batch: gdjs.InstanceBatch | null, slot: integer): void;
    getInstanceBatchSlot(): integer;
    canBeInstanced?(): boolean;
  }
}
