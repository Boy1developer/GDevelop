namespace gdjs {
  // Three.js materials for a cube and the order of faces in the object is different,
  // so we keep the mapping from one to the other.
  const faceIndexToMaterialIndex = {
    3: 0, // right
    2: 1, // left
    5: 2, // bottom
    4: 3, // top
    0: 4, // front
    1: 5, // back
  };
  const materialIndexToFaceIndex = {
    0: 3,
    1: 2,
    2: 5,
    3: 4,
    4: 0,
    5: 1,
  };

  const noRepeatTextureVertexIndexToUvMapping = {
    0: [0, 0],
    1: [1, 0],
    2: [0, 1],
    3: [1, 1],
  };

  const noRepeatTextureVertexIndexToUvMappingForLeftAndRightFacesTowardsZ = {
    0: [0, 1],
    1: [0, 0],
    2: [1, 1],
    3: [1, 0],
  };

  /**
   * Draw a source image into an offscreen canvas using 9-slice (panel sprite)
   * scaling: corners keep their source size, edges stretch on one axis and the
   * center stretches on both. This mirrors the editor renderer implementation
   * in `Extensions/3D/JsExtension.js`.
   *
   * Default width/height are used as a fallback face size when a dimension is
   * 0, as there is no rendered size to derive the canvas resolution from.
   * Corners are always unscaled; when `repeat` is true the edges and center
   * are tiled at native scale instead of stretched.
   */
  const drawPanelSpriteFaceToCanvas = (
    image: HTMLImageElement | HTMLCanvasElement,
    width: number,
    height: number,
    settings: gdjs.Cube3DPanelSpriteFaceSettings,
    smooth: boolean,
    repeat: boolean
  ): HTMLCanvasElement | null => {
    if (!image) return null;
    const srcWidth = (image as HTMLImageElement).naturalWidth || image.width;
    const srcHeight = (image as HTMLImageElement).naturalHeight || image.height;
    if (!srcWidth || !srcHeight) return null;

    const targetWidth = width > 0 ? width : settings.defaultWidth;
    const targetHeight = height > 0 ? height : settings.defaultHeight;
    const canvasWidth = Math.max(1, Math.round(targetWidth));
    const canvasHeight = Math.max(1, Math.round(targetHeight));

    // Clamp the margins to the source image so every region is valid.
    const left = Math.max(0, Math.min(settings.leftMargin, srcWidth));
    const right = Math.max(0, Math.min(settings.rightMargin, srcWidth - left));
    const top = Math.max(0, Math.min(settings.topMargin, srcHeight));
    const bottom = Math.max(
      0,
      Math.min(settings.bottomMargin, srcHeight - top)
    );

    // Shrink borders proportionally when the face is smaller than them
    // (same behaviour as the Panel Sprite object).
    let dstLeft = left;
    let dstRight = right;
    if (canvasWidth - left - right < 0 && left + right > 0) {
      dstLeft = (canvasWidth * left) / (left + right);
      dstRight = canvasWidth - dstLeft;
    }
    let dstTop = top;
    let dstBottom = bottom;
    if (canvasHeight - top - bottom < 0 && top + bottom > 0) {
      dstTop = (canvasHeight * top) / (top + bottom);
      dstBottom = canvasHeight - dstTop;
    }

    const canvas = document.createElement('canvas');
    canvas.width = canvasWidth;
    canvas.height = canvasHeight;
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.imageSmoothingEnabled = smooth;

    const draw = (
      sx: number,
      sy: number,
      sw: number,
      sh: number,
      dx: number,
      dy: number,
      dw: number,
      dh: number
    ) => {
      if (sw <= 0 || sh <= 0 || dw <= 0 || dh <= 0) return;
      context.drawImage(image, sx, sy, sw, sh, dx, dy, dw, dh);
    };

    const drawRepeated = (
      sx: number,
      sy: number,
      sw: number,
      sh: number,
      dx: number,
      dy: number,
      dw: number,
      dh: number,
      axis: 'x' | 'y' | 'both'
    ) => {
      if (sw <= 0 || sh <= 0 || dw <= 0 || dh <= 0) return;
      const leftX = Math.round(dx);
      const topY = Math.round(dy);
      const rightX = Math.round(dx + dw);
      const bottomY = Math.round(dy + dh);
      const regionWidth = rightX - leftX;
      const regionHeight = bottomY - topY;
      if (regionWidth <= 0 || regionHeight <= 0) return;
      const repeatX = axis === 'x' || axis === 'both';
      const repeatY = axis === 'y' || axis === 'both';
      const tileWidth = repeatX ? Math.max(1, Math.round(sw)) : regionWidth;
      const tileHeight = repeatY ? Math.max(1, Math.round(sh)) : regionHeight;

      context.save();
      context.beginPath();
      context.rect(leftX, topY, regionWidth, regionHeight);
      context.clip();
      for (let y = topY; y < bottomY; y += tileHeight) {
        for (let x = leftX; x < rightX; x += tileWidth) {
          context.drawImage(image, sx, sy, sw, sh, x, y, tileWidth, tileHeight);
        }
      }
      context.restore();
    };

    const drawSlice = (
      sx: number,
      sy: number,
      sw: number,
      sh: number,
      dx: number,
      dy: number,
      dw: number,
      dh: number,
      axis: 'x' | 'y' | 'both'
    ) => {
      if (repeat) drawRepeated(sx, sy, sw, sh, dx, dy, dw, dh, axis);
      else draw(sx, sy, sw, sh, dx, dy, dw, dh);
    };

    const centerWidth = canvasWidth - dstLeft - dstRight;
    const centerHeight = canvasHeight - dstTop - dstBottom;
    const srcCenterWidth = srcWidth - left - right;
    const srcCenterHeight = srcHeight - top - bottom;
    const srcRightX = srcWidth - right;
    const srcBottomY = srcHeight - bottom;
    const dstRightX = canvasWidth - dstRight;
    const dstBottomY = canvasHeight - dstBottom;

    draw(0, 0, left, top, 0, 0, dstLeft, dstTop);
    drawSlice(
      left,
      0,
      srcCenterWidth,
      top,
      dstLeft,
      0,
      centerWidth,
      dstTop,
      'x'
    );
    draw(srcRightX, 0, right, top, dstRightX, 0, dstRight, dstTop);
    drawSlice(
      0,
      top,
      left,
      srcCenterHeight,
      0,
      dstTop,
      dstLeft,
      centerHeight,
      'y'
    );
    drawSlice(
      left,
      top,
      srcCenterWidth,
      srcCenterHeight,
      dstLeft,
      dstTop,
      centerWidth,
      centerHeight,
      'both'
    );
    drawSlice(
      srcRightX,
      top,
      right,
      srcCenterHeight,
      dstRightX,
      dstTop,
      dstRight,
      centerHeight,
      'y'
    );
    draw(0, srcBottomY, left, bottom, 0, dstBottomY, dstLeft, dstBottom);
    drawSlice(
      left,
      srcBottomY,
      srcCenterWidth,
      bottom,
      dstLeft,
      dstBottomY,
      centerWidth,
      dstBottom,
      'x'
    );
    draw(
      srcRightX,
      srcBottomY,
      right,
      bottom,
      dstRightX,
      dstBottomY,
      dstRight,
      dstBottom
    );

    return canvas;
  };

  /** front/back: width x height, left/right: depth x height, top/bottom: width x depth. */
  const getFaceSizeFromObject = (
    runtimeObject: gdjs.Cube3DRuntimeObject,
    faceIndex: integer
  ): [number, number] => {
    const x = Math.abs(runtimeObject.getWidth());
    const y = Math.abs(runtimeObject.getHeight());
    const z = Math.abs(runtimeObject.getDepth());
    if (faceIndex === 2 || faceIndex === 3) return [z, y];
    if (faceIndex === 4 || faceIndex === 5) return [x, z];
    return [x, y];
  };

  let transparentMaterial: THREE.MeshBasicMaterial;
  const getTransparentMaterial = () => {
    if (!transparentMaterial)
      transparentMaterial = new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        // Set the alpha test to to ensure the faces behind are rendered
        // (no "back face culling" that would still be done if alphaTest is not set).
        alphaTest: 1,
      });

    return transparentMaterial;
  };

  const getFaceMaterial = (
    runtimeObject: gdjs.Cube3DRuntimeObject,
    faceIndex: integer,
    faceWidth: number,
    faceHeight: number,
    generatedTextures: Array<THREE.CanvasTexture | null>
  ) => {
    // Always release a previously generated texture, even when the face
    // becomes hidden or panel sprite is turned off.
    if (generatedTextures[faceIndex]) {
      generatedTextures[faceIndex]!.dispose();
      generatedTextures[faceIndex] = null;
    }

    if (!runtimeObject.isFaceAtIndexVisible(faceIndex))
      return getTransparentMaterial();

    const imageManager = runtimeObject
      .getInstanceContainer()
      .getGame()
      .getImageManager();
    const resourceName = runtimeObject.getFaceAtIndexResourceName(faceIndex);
    const material = imageManager.getThreeMaterial(resourceName, {
      useTransparentTexture: runtimeObject.shouldUseTransparentTexture(),
      forceBasicMaterial:
        runtimeObject._materialType ===
        gdjs.Cube3DRuntimeObject.MaterialType.Basic,
      vertexColors: true,
    });

    if (!runtimeObject.isPanelSpriteEnabledOnFaceAtIndex(faceIndex)) {
      return material;
    }

    const textureMaterial = material as THREE.MeshBasicMaterial;
    const image = textureMaterial.map
      ? (textureMaterial.map.image as HTMLImageElement)
      : null;
    if (!image) return material;
    const smooth =
      imageManager.getPIXITexture(resourceName).baseTexture.scaleMode !==
      PIXI.SCALE_MODES.NEAREST;
    const canvas = drawPanelSpriteFaceToCanvas(
      image,
      faceWidth,
      faceHeight,
      runtimeObject.getPanelSpriteFaceSettingsAtIndex(faceIndex),
      smooth,
      runtimeObject.getPanelSpriteFaceSettingsAtIndex(faceIndex).repeat
    );
    if (!canvas) return material;

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.magFilter = smooth ? THREE.LinearFilter : THREE.NearestFilter;
    texture.minFilter = smooth ? THREE.LinearFilter : THREE.NearestFilter;
    texture.needsUpdate = true;
    generatedTextures[faceIndex] = texture;

    const panelMaterial = material.clone() as THREE.MeshBasicMaterial;
    panelMaterial.map = texture;
    return panelMaterial;
  };

  class Cube3DRuntimeObjectPixiRenderer extends gdjs.RuntimeObject3DRenderer {
    private _cube3DRuntimeObject: gdjs.Cube3DRuntimeObject;
    private _boxMesh: THREE.Mesh;
    private _panelSpriteTextures: Array<THREE.CanvasTexture | null>;

    constructor(
      runtimeObject: gdjs.Cube3DRuntimeObject,
      instanceContainer: gdjs.RuntimeInstanceContainer
    ) {
      const geometry = new THREE.BoxGeometry(1, 1, 1);
      const panelSpriteTextures: Array<THREE.CanvasTexture | null> = new Array(
        6
      ).fill(null);

      const materials: THREE.Material[] = new Array(6)
        .fill(0)
        .map((_, index) => {
          const faceIndex = materialIndexToFaceIndex[index];
          const [faceWidth, faceHeight] = getFaceSizeFromObject(
            runtimeObject,
            faceIndex
          );
          return getFaceMaterial(
            runtimeObject,
            faceIndex,
            faceWidth,
            faceHeight,
            panelSpriteTextures
          );
        });
      const boxMesh = new THREE.Mesh(geometry, materials);

      super(runtimeObject, instanceContainer, boxMesh);
      this._boxMesh = boxMesh;
      this._panelSpriteTextures = panelSpriteTextures;
      this._cube3DRuntimeObject = runtimeObject;

      boxMesh.receiveShadow = this._cube3DRuntimeObject._isReceivingShadow;
      boxMesh.castShadow = this._cube3DRuntimeObject._isCastingShadow;
      this.updateSize();
      this.updatePosition();
      this.updateRotation();
      this.updateTint();
    }

    updateTint() {
      const wasBatched = !!this.getInstanceBatch();
      if (wasBatched) this.removeFromInstanceBatch();
      const tints: number[] = [];

      const normalizedTint = gdjs
        .rgbOrHexToRGBColor(this._cube3DRuntimeObject.getColor())
        .map((component) => component / 255);

      for (
        let i = 0;
        i < this._boxMesh.geometry.attributes.position.count;
        i++
      ) {
        tints.push(...normalizedTint);
      }

      this._boxMesh.geometry.setAttribute(
        'color',
        new THREE.BufferAttribute(new Float32Array(tints), 3)
      );
      if (wasBatched) this.tryAddToBatch();
    }
    updateShadowCasting() {
      this._boxMesh.castShadow = this._cube3DRuntimeObject._isCastingShadow;
      this.refreshBatch();
    }
    updateShadowReceiving() {
      this._boxMesh.receiveShadow =
        this._cube3DRuntimeObject._isReceivingShadow;
      this.refreshBatch();
    }

    private refreshBatch(): void {
      const parent = this._boxMesh.parent || this._instanceBatchParent;
      if (gdjs.InstanceBatcher.refreshOwner(parent, this, this._boxMesh)) {
        if (parent) parent.remove(this._boxMesh);
      } else if (!this._instanceBatch) {
        this.setSourceMeshVisibleInFallback(true);
      }
    }

    override tryAddToInstanceBatch(): void {
      this.tryAddToBatch();
    }

    updateInstancingEligibility(): void {
      const parent = this._boxMesh.parent || this._instanceBatchParent;
      if (gdjs.InstanceBatcher.refreshOwner(parent, this, this._boxMesh)) {
        if (parent) parent.remove(this._boxMesh);
      } else if (!this.getInstanceBatch()) {
        this.setSourceMeshVisibleInFallback(true);
      }
    }

    canBeInstanced(): boolean {
      if (!this._cube3DRuntimeObject._allowInstancing) {
        return false;
      }
      for (let faceIndex = 0; faceIndex < 6; faceIndex++) {
        if (
          this._cube3DRuntimeObject.isPanelSpriteEnabledOnFaceAtIndex(
            faceIndex
          ) ||
          this._cube3DRuntimeObject.shouldRepeatTextureOnFaceAtIndex(faceIndex)
        ) {
          return false;
        }
      }
      return true;
    }

    private tryAddToBatch(): void {
      if (this.getInstanceBatch()) return;
      const runtimeObject = this._cube3DRuntimeObject;
      if (runtimeObject.isHidden()) return;
      const physicsBehavior = runtimeObject.getBehavior('Physics3DBehavior');
      if (
        physicsBehavior &&
        !(
          physicsBehavior as gdjs.RuntimeBehavior & { isStatic?: () => boolean }
        ).isStatic?.()
      ) {
        return;
      }
      const layerRenderer = runtimeObject
        .getInstanceContainer()
        .getLayer(runtimeObject.getLayer())
        .getRenderer();
      const parent = layerRenderer.getThreeGroup();
      if (!parent) return;
      if (gdjs.InstanceBatcher.registerOwner(parent, this, this._boxMesh)) {
        parent.remove(this._boxMesh);
      } else if (!this._cube3DRuntimeObject._allowInstancing) {
        this.setSourceMeshVisibleInFallback(true);
      }
    }

    updateFace(faceIndex: integer) {
      const wasBatched = !!this.getInstanceBatch();
      if (wasBatched) this.removeFromInstanceBatch();
      const materialIndex = faceIndexToMaterialIndex[faceIndex];
      if (materialIndex === undefined) return;

      const [faceWidth, faceHeight] = this._getFaceSize(faceIndex);
      this._boxMesh.material[materialIndex] = getFaceMaterial(
        this._cube3DRuntimeObject,
        faceIndex,
        faceWidth,
        faceHeight,
        this._panelSpriteTextures
      );
      if (this._cube3DRuntimeObject.isFaceAtIndexVisible(faceIndex)) {
        this.updateTextureUvMapping(faceIndex);
      }
      if (wasBatched) this.tryAddToBatch();
    }

    /** front/back: width x height, left/right: depth x height, top/bottom: width x depth. */
    private _getFaceSize(faceIndex: integer): [number, number] {
      const x = Math.abs(this._boxMesh.scale.x);
      const y = Math.abs(this._boxMesh.scale.y);
      const z = Math.abs(this._boxMesh.scale.z);
      if (faceIndex === 2 || faceIndex === 3) return [z, y];
      if (faceIndex === 4 || faceIndex === 5) return [x, z];
      return [x, y];
    }

    updateSize(): void {
      const wasBatched = !!this.getInstanceBatch();
      if (wasBatched) this.removeFromInstanceBatch();
      super.updateSize();
      // The 9-slice canvases must be regenerated when the face sizes change.
      for (let faceIndex = 0; faceIndex < 6; faceIndex++) {
        if (
          this._cube3DRuntimeObject.isPanelSpriteEnabledOnFaceAtIndex(faceIndex)
        ) {
          this.updateFace(faceIndex);
        }
      }
      this.updateTextureUvMapping();
      if (wasBatched) this.tryAddToBatch();
    }

    /** Release the canvases generated for panel sprite faces. */
    dispose(): void {
      this.removeFromInstanceBatch();
      for (let faceIndex = 0; faceIndex < 6; faceIndex++) {
        if (this._panelSpriteTextures[faceIndex]) {
          this._panelSpriteTextures[faceIndex]!.dispose();
          this._panelSpriteTextures[faceIndex] = null;
        }
      }
    }

    /**
     * Updates the UV mapping of the geometry in order to repeat a material
     * over the different faces of the cube.
     * The mesh must be configured with a list of materials in order
     * for the method to work.
     * @param faceIndex The face index to update. If undefined, updates all the faces.
     */
    updateTextureUvMapping(faceIndex?: number) {
      // @ts-ignore - position is stored as a Float32BufferAttribute
      const pos: THREE.BufferAttribute =
        this._boxMesh.geometry.getAttribute('position');
      // @ts-ignore - uv is stored as a Float32BufferAttribute
      const uvMapping: THREE.BufferAttribute =
        this._boxMesh.geometry.getAttribute('uv');
      const startIndex =
        faceIndex === undefined ? 0 : faceIndexToMaterialIndex[faceIndex] * 4;
      const endIndex =
        faceIndex === undefined
          ? 23
          : faceIndexToMaterialIndex[faceIndex] * 4 + 3;
      const tileScale = this._cube3DRuntimeObject.getTileScale() || 1;
      for (
        let vertexIndex = startIndex;
        vertexIndex <= endIndex;
        vertexIndex++
      ) {
        const materialIndex = Math.floor(
          vertexIndex /
            // Each face of the cube has 4 points
            4
        );
        const material = this._boxMesh.material[materialIndex];
        if (!material || !material.map) {
          continue;
        }

        const shouldRepeatTexture =
          this._cube3DRuntimeObject.shouldRepeatTextureOnFaceAtIndex(
            materialIndexToFaceIndex[materialIndex]
          );

        const shouldOrientateFacesTowardsY =
          this._cube3DRuntimeObject.getFacesOrientation() === 'Y';

        let x: float, y: float;
        switch (materialIndex) {
          case 0:
            // Right face
            if (shouldRepeatTexture) {
              if (shouldOrientateFacesTowardsY) {
                x =
                  -(this._boxMesh.scale.z / material.map.source.data.width) *
                  (pos.getZ(vertexIndex) - 0.5);
                y =
                  -(this._boxMesh.scale.y / material.map.source.data.height) *
                  (pos.getY(vertexIndex) + 0.5);
              } else {
                x =
                  -(this._boxMesh.scale.y / material.map.source.data.width) *
                  (pos.getY(vertexIndex) - 0.5);
                y =
                  (this._boxMesh.scale.z / material.map.source.data.height) *
                  (pos.getZ(vertexIndex) - 0.5);
              }
            } else {
              if (shouldOrientateFacesTowardsY) {
                [x, y] = noRepeatTextureVertexIndexToUvMapping[vertexIndex % 4];
              } else {
                [x, y] =
                  noRepeatTextureVertexIndexToUvMappingForLeftAndRightFacesTowardsZ[
                    vertexIndex % 4
                  ];
              }
            }
            break;
          case 1:
            // Left face
            if (shouldRepeatTexture) {
              if (shouldOrientateFacesTowardsY) {
                x =
                  (this._boxMesh.scale.z / material.map.source.data.width) *
                  (pos.getZ(vertexIndex) + 0.5);
                y =
                  -(this._boxMesh.scale.y / material.map.source.data.height) *
                  (pos.getY(vertexIndex) + 0.5);
              } else {
                x =
                  (this._boxMesh.scale.y / material.map.source.data.width) *
                  (pos.getY(vertexIndex) + 0.5);
                y =
                  (this._boxMesh.scale.z / material.map.source.data.height) *
                  (pos.getZ(vertexIndex) - 0.5);
              }
            } else {
              if (shouldOrientateFacesTowardsY) {
                [x, y] = noRepeatTextureVertexIndexToUvMapping[vertexIndex % 4];
              } else {
                [x, y] =
                  noRepeatTextureVertexIndexToUvMappingForLeftAndRightFacesTowardsZ[
                    vertexIndex % 4
                  ];
                x = -x;
                y = -y;
              }
            }
            break;
          case 2:
            // Bottom face
            if (shouldRepeatTexture) {
              x =
                (this._boxMesh.scale.x / material.map.source.data.width) *
                (pos.getX(vertexIndex) + 0.5);
              y =
                (this._boxMesh.scale.z / material.map.source.data.height) *
                (pos.getZ(vertexIndex) - 0.5);
            } else {
              [x, y] = noRepeatTextureVertexIndexToUvMapping[vertexIndex % 4];
            }
            break;
          case 3:
            // Top face
            if (shouldRepeatTexture) {
              if (shouldOrientateFacesTowardsY) {
                x =
                  (this._boxMesh.scale.x / material.map.source.data.width) *
                  (pos.getX(vertexIndex) + 0.5);
                y =
                  -(this._boxMesh.scale.z / material.map.source.data.height) *
                  (pos.getZ(vertexIndex) + 0.5);
              } else {
                x =
                  -(this._boxMesh.scale.x / material.map.source.data.width) *
                  (pos.getX(vertexIndex) - 0.5);
                y =
                  (this._boxMesh.scale.z / material.map.source.data.height) *
                  (pos.getZ(vertexIndex) - 0.5);
              }
            } else {
              [x, y] = noRepeatTextureVertexIndexToUvMapping[vertexIndex % 4];
              if (!shouldOrientateFacesTowardsY) {
                x = -x;
                y = -y;
              }
            }
            break;
          case 4:
            // Front face
            if (shouldRepeatTexture) {
              x =
                (this._boxMesh.scale.x / material.map.source.data.width) *
                (pos.getX(vertexIndex) + 0.5);
              y =
                -(this._boxMesh.scale.y / material.map.source.data.height) *
                (pos.getY(vertexIndex) + 0.5);
            } else {
              [x, y] = noRepeatTextureVertexIndexToUvMapping[vertexIndex % 4];
            }
            break;
          case 5:
            // Back face
            const shouldBackFaceBeUpThroughXAxisRotation =
              this._cube3DRuntimeObject.getBackFaceUpThroughWhichAxisRotation() ===
              'X';

            if (shouldRepeatTexture) {
              x =
                (shouldBackFaceBeUpThroughXAxisRotation ? 1 : -1) *
                (this._boxMesh.scale.x / material.map.source.data.width) *
                (pos.getX(vertexIndex) +
                  (shouldBackFaceBeUpThroughXAxisRotation ? 1 : -1) * 0.5);
              y =
                (shouldBackFaceBeUpThroughXAxisRotation ? 1 : -1) *
                (this._boxMesh.scale.y / material.map.source.data.height) *
                (pos.getY(vertexIndex) +
                  (shouldBackFaceBeUpThroughXAxisRotation ? -1 : 1) * 0.5);
            } else {
              [x, y] = noRepeatTextureVertexIndexToUvMapping[vertexIndex % 4];
              if (shouldBackFaceBeUpThroughXAxisRotation) {
                x = -x;
                y = -y;
              }
            }
            break;
          default:
            [x, y] = noRepeatTextureVertexIndexToUvMapping[vertexIndex % 4];
        }
        if (shouldRepeatTexture && tileScale !== 1) {
          x /= tileScale;
          y /= tileScale;
        }
        uvMapping.setXY(vertexIndex, x, y);
      }
      uvMapping.needsUpdate = true;
    }

    _updateMaterials() {
      for (let index = 0; index < 6; index++) {
        this.updateFace(index);
      }
    }
  }

  /** @category Renderers > 3D Box */
  export const Cube3DRuntimeObjectRenderer = Cube3DRuntimeObjectPixiRenderer;
  /** @category Renderers > 3D Box */
  export type Cube3DRuntimeObjectRenderer = Cube3DRuntimeObjectPixiRenderer;
}
