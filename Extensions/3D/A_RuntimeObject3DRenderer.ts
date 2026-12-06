namespace gdjs {
  /** @category Renderers */
  export abstract class RuntimeObject3DRenderer {
    protected _object: gdjs.RuntimeObject3D;
    private _threeObject3D: THREE.Object3D;
    private _instanceBatch: gdjs.InstanceBatch | null = null;
    private _instanceBatchSlot: integer = -1;
    private _basis: Basis | null = null;
    private static matrix4: THREE.Matrix4 | null = null;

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

    setInstanceBatch(batch: gdjs.InstanceBatch | null, slot: integer): void {
      this._instanceBatch = batch;
      this._instanceBatchSlot = slot;
    }

    getInstanceBatchSlot(): integer {
      return this._instanceBatchSlot;
    }

    getInstanceBatch(): gdjs.InstanceBatch | null {
      return this._instanceBatch;
    }

    updateInstanceBatch(): void {
      if (!this._instanceBatch) return;
      this._threeObject3D.updateMatrix();
      this._instanceBatch.update(
        this._instanceBatchSlot,
        this._threeObject3D.matrix
      );
    }

    removeFromInstanceBatch(): void {
      if (this._instanceBatch) {
        this._instanceBatch.remove(this._instanceBatchSlot);
      }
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
        this.removeFromInstanceBatch();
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
      this.removeFromInstanceBatch();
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
