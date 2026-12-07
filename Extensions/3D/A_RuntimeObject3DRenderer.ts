namespace gdjs {
  /** @category Renderers */
  export abstract class RuntimeObject3DRenderer {
    protected _object: gdjs.RuntimeObject3D;
    private _threeObject3D: THREE.Object3D;
    protected _instanceBatch: gdjs.InstanceBatch | null = null;
    private _instanceBatchSlot: integer = -1;
    private _instanceBatchCell: string | null = null;
    protected _instanceBatchParent: THREE.Object3D | null = null;
    private _instanceBatchKey: string | null = null;
    private _basis: Basis | null = null;
    private static matrix4: THREE.Matrix4 | null = null;
    private static scratchPosition = new THREE.Vector3();
    private static scratchMatrix = new THREE.Matrix4();
    private static _getScratchPosition(): THREE.Vector3 {
      return gdjs.RuntimeObject3DRenderer.scratchPosition;
    }

    constructor(
      runtimeObject: gdjs.RuntimeObject3D,
      instanceContainer: gdjs.RuntimeInstanceContainer,
      threeObject3D: THREE.Object3D
    ) {
      this._object = runtimeObject;
      this._threeObject3D = threeObject3D;
      this._threeObject3D.rotation.order = 'ZYX';
      //@ts-ignore
      this._threeObject3D.gdjsRuntimeObject = runtimeObject;

      instanceContainer
        .getLayer('')
        .getRenderer()
        .add3DRendererObject(this._threeObject3D);
    }

    get3DRendererObject() {
      return this._threeObject3D;
    }

    getRuntimeObject(): gdjs.RuntimeObject3D {
      return this._object;
    }

    setInstanceBatch(batch: gdjs.InstanceBatch | null, slot: integer): void {
      this._instanceBatch = batch;
      this._instanceBatchSlot = slot;
    }

    getInstanceBatchSlot(): integer {
      return this._instanceBatchSlot;
    }

    setInstanceBatchCell(cell: string | null): void {
      this._instanceBatchCell = cell;
    }

    setInstanceBatchKey(key: string | null): void {
      this._instanceBatchKey = key;
    }

    setInstanceBatchParent(parent: THREE.Object3D | null): void {
      this._instanceBatchParent = parent;
    }

    restoreSourceMeshFromInstanceBatch(): void {
      const layerRenderer = this._object
        .getInstanceContainer()
        .getLayer(this._object.getLayer())
        .getRenderer();
      const parent = layerRenderer.getThreeGroup();
      if (parent && !this._object.isHidden() && !this._threeObject3D.parent) {
        parent.add(this._threeObject3D);
      }
      this.setInstanceBatch(null, -1);
      this._instanceBatchCell = null;
    }

    setSourceMeshVisibleInFallback(visible: boolean): void {
      const layerRenderer = this._object
        .getInstanceContainer()
        .getLayer(this._object.getLayer())
        .getRenderer();
      const parent = layerRenderer.getThreeGroup();
      if (visible && parent && !this._object.isHidden()) {
        if (!this._threeObject3D.parent) parent.add(this._threeObject3D);
        this._threeObject3D.visible = true;
      } else {
        this._threeObject3D.visible = false;
        if (this._threeObject3D.parent) {
          this._threeObject3D.parent.remove(this._threeObject3D);
        }
      }
    }

    getRuntimeScene(): gdjs.RuntimeScene {
      return this._object.getInstanceContainer().getScene();
    }

    getInstanceBatch(): gdjs.InstanceBatch | null {
      return this._instanceBatch;
    }

    updateInstanceBatch(): void {
      if (!this._instanceBatch) {
        this.tryAddToInstanceBatch();
        return;
      }
      this._threeObject3D.updateMatrix();
      const position = gdjs.RuntimeObject3DRenderer._getScratchPosition();
      position.setFromMatrixPosition(this._threeObject3D.matrix);
      const layerRenderer = this._object
        .getInstanceContainer()
        .getLayer(this._object.getLayer())
        .getRenderer();
      const parent = layerRenderer.getThreeGroup();
      if (parent) {
        parent.updateMatrixWorld(true);
        position.applyMatrix4(parent.matrixWorld);
      }
      const cellSize = gdjs.InstanceBatcher.getCellSize(parent);
      const nextKeySuffix = `${Math.floor(position.x / cellSize)},${Math.floor(position.y / cellSize)},${Math.floor(position.z / cellSize)}`;
      if (
        this._instanceBatchCell !== nextKeySuffix ||
        this._instanceBatchKey?.split('|').slice(3, 4)[0] !== nextKeySuffix
      ) {
        this.removeFromInstanceBatch(true);
        this.tryAddToInstanceBatch();
        return;
      }
      gdjs.RuntimeObject3DRenderer.scratchMatrix.copy(
        this._threeObject3D.matrix
      );
      if (this._object instanceof gdjs.Model3DRuntimeObject) {
        this._threeObject3D.updateMatrixWorld(true);
        gdjs.RuntimeObject3DRenderer.scratchMatrix.copy(
          this._threeObject3D.matrixWorld
        );
        gdjs.RuntimeObject3DRenderer.scratchMatrix.premultiply(
          gdjs.InstanceBatcher.getParentInverseMatrix(parent)
        );
      }
      this._instanceBatch.update(
        this._instanceBatchSlot,
        gdjs.RuntimeObject3DRenderer.scratchMatrix
      );
    }

    removeFromInstanceBatch(restoreSourceMesh: boolean = false): void {
      if (!this._instanceBatch) return;
      this._instanceBatch.remove(this._instanceBatchSlot);
      this._instanceBatchParent = null;
      if (restoreSourceMesh) {
        const layerRenderer = this._object
          .getInstanceContainer()
          .getLayer(this._object.getLayer())
          .getRenderer();
        const parent = layerRenderer.getThreeGroup();
        if (parent && !this._threeObject3D.parent) {
          parent.add(this._threeObject3D);
        }
      }
    }

    refreshInstanceBatchEligibility(): void {
      if (this._instanceBatch) this.removeFromInstanceBatch(true);
      else if (this._instanceBatchParent) {
        gdjs.InstanceBatcher.unregisterOwner(this._instanceBatchParent, this);
      }
      this._instanceBatchParent = null;
      this.tryAddToInstanceBatch();
    }

    updatePosition() {
      this._threeObject3D.position.set(
        this._object.getX() + this._object.getWidth() / 2,
        this._object.getY() + this._object.getHeight() / 2,
        this._object.getZ() + this._object.getDepth() / 2
      );
      this.updateInstanceBatch();
    }

    updateRotation() {
      this._threeObject3D.rotation.set(
        gdjs.toRad(this._object.getRotationX()),
        gdjs.toRad(this._object.getRotationY()),
        gdjs.toRad(this._object.angle)
      );
      this.invalidateRotation();
      this.updateInstanceBatch();
    }

    updateSize() {
      const object = this._object;
      this._threeObject3D.scale.set(
        object.isFlippedX() ? -object.getWidth() : object.getWidth(),
        object.isFlippedY() ? -object.getHeight() : object.getHeight(),
        object.isFlippedZ() ? -object.getDepth() : object.getDepth()
      );
      this.updatePosition();
      this.updateInstanceBatch();
    }

    updateVisibility() {
      this._threeObject3D.visible = !this._object.isHidden();
      if (this._instanceBatch) {
        this.removeFromInstanceBatch(!this._object.isHidden());
      } else if (!this._object.isHidden()) {
        this.tryAddToInstanceBatch();
      }
    }

    tryAddToInstanceBatch(): void {}

    onLayerChanged(layerName: string): void {
      if (this._instanceBatch) this.removeFromInstanceBatch();
      const layerRenderer = this._object
        .getInstanceContainer()
        .getLayer(layerName)
        .getRenderer();
      const parent = layerRenderer.getThreeGroup();
      if (parent) {
        parent.add(this._threeObject3D);
        this.tryAddToInstanceBatch();
      }
    }

    onDeletedFromScene(): void {
      const parent = this._instanceBatchParent;
      const wasBatched = !!this._instanceBatch;
      if (wasBatched) this.removeFromInstanceBatch();
      if (parent && !wasBatched) {
        gdjs.InstanceBatcher.unregisterOwner(parent, this);
      }
      this._instanceBatchParent = null;
    }

    invalidateRotation(): void {
      if (this._basis) {
        this._basis.isDirty = true;
      }
    }

    getForwardX(): float {
      return this.getBasis().forwardX;
    }

    getForwardY(): float {
      return this.getBasis().forwardY;
    }

    getForwardZ(): float {
      return this.getBasis().forwardZ;
    }

    getUpX(): float {
      return this.getBasis().upX;
    }

    getUpY(): float {
      return this.getBasis().upY;
    }

    getUpZ(): float {
      return this.getBasis().upZ;
    }

    getRightX(): float {
      return this.getBasis().rightX;
    }

    getRightY(): float {
      return this.getBasis().rightY;
    }

    getRightZ(): float {
      return this.getBasis().rightZ;
    }

    private getBasis(): Basis {
      if (!this._basis) {
        this._basis = new Basis();
      }
      if (!this._basis.isDirty) {
        return this._basis;
      }

      let rotationMatrix = gdjs.RuntimeObject3DRenderer.matrix4;
      if (!rotationMatrix) {
        rotationMatrix = new THREE.Matrix4();
        gdjs.RuntimeObject3DRenderer.matrix4 = rotationMatrix;
      }
      rotationMatrix.makeRotationFromEuler(this._threeObject3D.rotation);
      const elements = rotationMatrix.elements;

      this._basis.forwardX = elements[0];
      this._basis.forwardY = elements[1];
      this._basis.forwardZ = elements[2];

      this._basis.rightX = -elements[4];
      this._basis.rightY = -elements[5];
      this._basis.rightZ = -elements[6];

      this._basis.upX = elements[8];
      this._basis.upY = elements[9];
      this._basis.upZ = elements[10];

      return this._basis;
    }
  }

  class Basis {
    isDirty = true;
    forwardX: float = 0;
    forwardY: float = 0;
    forwardZ: float = 0;
    upX: float = 0;
    upY: float = 0;
    upZ: float = 0;
    rightX: float = 0;
    rightY: float = 0;
    rightZ: float = 0;
  }
}
