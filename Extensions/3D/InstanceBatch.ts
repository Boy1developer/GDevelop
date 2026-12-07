namespace gdjs {
  export interface InstanceBatchOwner {
    setInstanceBatch(batch: gdjs.InstanceBatch | null, slot: integer): void;
    getInstanceBatchSlot(): integer;
    restoreSourceMeshFromInstanceBatch?(): void;
    setSourceMeshVisibleInFallback?(visible: boolean): void;
    setInstanceBatchKey?(key: string | null): void;
    setInstanceBatchCell?(cell: string | null): void;
    setInstanceBatchParent?(parent: THREE.Object3D | null): void;
  }

  /** A growable InstancedMesh with swap-removal and dirty-range uploads. */
  export class InstanceBatch {
    mesh: THREE.InstancedMesh;
    private _capacity: integer;
    private _count: integer = 0;
    private _owners: Array<gdjs.InstanceBatchOwner | null> = [];
    private _dirtyMin: integer = Infinity;
    private _dirtyMax: integer = -1;
    private _boundsDirty: boolean = true;
    private _matrix = new THREE.Matrix4();
    private _color = new THREE.Color();

    constructor(
      private _parent: THREE.Object3D,
      private _geometry: THREE.BufferGeometry,
      private _material: THREE.Material | THREE.Material[],
      private _onRemove: (owner: gdjs.InstanceBatchOwner) => void,
      private _onEmpty: () => void,
      initialCapacity: integer = 64
    ) {
      this._capacity = Math.max(1, initialCapacity);
      this.mesh = this._createMesh(this._capacity);
      this._parent.add(this.mesh);
    }

    private _createMesh(capacity: integer): THREE.InstancedMesh {
      const mesh = new THREE.InstancedMesh(
        this._geometry,
        this._material,
        capacity
      );
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.count = this._count;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = true;
      return mesh;
    }

    add(
      owner: gdjs.InstanceBatchOwner,
      matrix: THREE.Matrix4,
      color?: THREE.Color
    ): integer {
      if (this._count >= this._capacity) {
        this._grow();
      }
      const slot = this._count++;
      this.mesh.count = this._count;
      this._owners[slot] = owner;
      this.mesh.setMatrixAt(slot, matrix);
      if (color) {
        this.mesh.setColorAt(slot, color);
      }
      owner.setInstanceBatch(this, slot);
      this._markDirty(slot);
      this._boundsDirty = true;
      return slot;
    }

    update(slot: integer, matrix: THREE.Matrix4, color?: THREE.Color): void {
      if (slot < 0 || slot >= this._count || !this._owners[slot]) return;
      this.mesh.setMatrixAt(slot, matrix);
      if (color) this.mesh.setColorAt(slot, color);
      this._markDirty(slot);
      this._boundsDirty = true;
    }

    remove(slot: integer): void {
      if (slot < 0 || slot >= this._count || !this._owners[slot]) return;
      const owner = this._owners[slot]!;
      const lastSlot = this._count - 1;
      const lastOwner = this._owners[lastSlot]!;
      owner.setInstanceBatch(null, -1);
      owner.setInstanceBatchKey?.(null);
      owner.setInstanceBatchCell?.(null);
      this._onRemove(owner);
      if (slot !== lastSlot) {
        this.mesh.getMatrixAt(lastSlot, this._matrix);
        this.mesh.setMatrixAt(slot, this._matrix);
        if (this.mesh.instanceColor) {
          this.mesh.getColorAt(lastSlot, this._color);
          this.mesh.setColorAt(slot, this._color);
        }
        this._owners[slot] = lastOwner;
        lastOwner.setInstanceBatch(this, slot);
        this._markDirty(slot);
      }
      this._owners[lastSlot] = null;
      this._count--;
      this.mesh.count = this._count;
      this.mesh.visible = this._count > 0;
      this._boundsDirty = true;
      this._markDirty(lastSlot);
      if (this._count === 0) {
        this.dispose();
        this._onEmpty();
      }
    }

    flush(): void {
      this.mesh.count = this._count;
      if (this._dirtyMax < 0) return;
      const attribute = this.mesh.instanceMatrix;
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(
        this._dirtyMin * 16,
        (this._dirtyMax - this._dirtyMin + 1) * 16
      );
      attribute.needsUpdate = true;
      if (this.mesh.instanceColor) {
        this.mesh.instanceColor.clearUpdateRanges();
        this.mesh.instanceColor.addUpdateRange(
          this._dirtyMin * 3,
          (this._dirtyMax - this._dirtyMin + 1) * 3
        );
        this.mesh.instanceColor.needsUpdate = true;
      }
      this._dirtyMin = Infinity;
      this._dirtyMax = -1;
      if (this._boundsDirty) {
        this.mesh.computeBoundingSphere();
        this._boundsDirty = false;
      }
    }

    get count(): integer {
      return this._count;
    }

    getOwner(slot: integer): gdjs.InstanceBatchOwner | null {
      return this._owners[slot] || null;
    }

    setRenderingEnabled(enabled: boolean): void {
      this.mesh.visible = enabled && this._count > 0;
    }

    getMatrixAt(slot: integer): THREE.Matrix4 {
      this.mesh.getMatrixAt(slot, this._matrix);
      return this._matrix;
    }

    getColorAt(slot: integer): THREE.Color {
      if (this.mesh.instanceColor) {
        this.mesh.getColorAt(slot, this._color);
      } else {
        this._color.setRGB(1, 1, 1);
      }
      return this._color;
    }

    dispose(): void {
      this._parent.remove(this.mesh);
      for (const owner of this._owners) {
        if (owner) {
          owner.setInstanceBatch(null, -1);
          owner.setInstanceBatchKey?.(null);
          owner.setInstanceBatchCell?.(null);
        }
      }
      this._owners.length = 0;
      this._count = 0;
      this.mesh.dispose();
    }

    private _grow(): void {
      const previousMesh = this.mesh;
      const previousCapacity = this._capacity;
      this._capacity *= 2;
      const nextMesh = this._createMesh(this._capacity);
      const matrix = new THREE.Matrix4();
      const color = new THREE.Color();
      for (let slot = 0; slot < this._count; slot++) {
        previousMesh.getMatrixAt(slot, matrix);
        nextMesh.setMatrixAt(slot, matrix);
        if (previousMesh.instanceColor) {
          previousMesh.getColorAt(slot, color);
          nextMesh.setColorAt(slot, color);
        }
      }
      nextMesh.count = this._count;
      this._parent.remove(previousMesh);
      this._parent.add(nextMesh);
      previousMesh.dispose();
      this.mesh = nextMesh;
      this._boundsDirty = true;
      if (previousCapacity > 0) {
        this._dirtyMin = 0;
        this._dirtyMax = this._count - 1;
      }
    }

    private _markDirty(slot: integer): void {
      this._dirtyMin = Math.min(this._dirtyMin, slot);
      this._dirtyMax = Math.max(this._dirtyMax, slot);
    }
  }
}
