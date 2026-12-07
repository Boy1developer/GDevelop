//@ts-check
/// <reference path="../JsExtensionTypes.d.ts" />
/**
 * This is a declaration of an extension for GDevelop 5.
 *
 * ℹ️ Changes in this file are watched and automatically imported if the editor
 * is running. You can also manually run `node import-GDJS-Runtime.js` (in newIDE/app/scripts).
 *
 * The file must be named "JsExtension.js", otherwise GDevelop won't load it.
 * ⚠️ If you make a change and the extension is not loaded, open the developer console
 * and search for any errors.
 *
 * More information on https://github.com/4ian/GDevelop/blob/master/newIDE/README-extensions.md
 */

/** The faces of a 3D box, in the order used by the runtime object. */
const cube3DFaceNames = ['front', 'back', 'left', 'right', 'top', 'bottom'];

/** Suffixes of the numeric panel sprite properties of a face. */
const cube3DPanelSpriteNumberSuffixes = [
  'TopMargin',
  'BottomMargin',
  'LeftMargin',
  'RightMargin',
  'DefaultWidth',
  'DefaultHeight',
];

/**
 * Draw a source image into an offscreen canvas using 9-slice (panel sprite)
 * scaling, so that the corners keep their original size while the edges and
 * the center are stretched.
 *
 * `defaultWidth` / `defaultHeight` are used as a fallback for the target size
 * when a dimension is 0 (see the runtime renderer for the same decision).
 *
 * @param {HTMLImageElement} image The source image of the face.
 * @param {number} width The target width of the face, in pixels.
 * @param {number} height The target height of the face, in pixels.
 * @param {{ topMargin: number, bottomMargin: number, leftMargin: number, rightMargin: number, defaultWidth: number, defaultHeight: number }} settings
 * @param {boolean} smooth Whether the image should be smoothed when scaled.
 * @param {boolean} repeat Whether edges and center are repeated at native scale.
 * @returns {HTMLCanvasElement | null}
 */
const drawPanelSpriteFaceToCanvas = (
  image,
  width,
  height,
  settings,
  smooth,
  repeat
) => {
  if (!image) return null;
  const srcWidth = image.naturalWidth || image.width;
  const srcHeight = image.naturalHeight || image.height;
  if (!srcWidth || !srcHeight) return null;

  // "Default width/height" are the reference (fallback) size of the face.
  const targetWidth = width > 0 ? width : settings.defaultWidth;
  const targetHeight = height > 0 ? height : settings.defaultHeight;
  const canvasWidth = Math.max(1, Math.round(targetWidth));
  const canvasHeight = Math.max(1, Math.round(targetHeight));

  // Clamp the margins to the source image so that all 9 regions are valid.
  const left = Math.max(0, Math.min(settings.leftMargin || 0, srcWidth));
  const right = Math.max(
    0,
    Math.min(settings.rightMargin || 0, srcWidth - left)
  );
  const top = Math.max(0, Math.min(settings.topMargin || 0, srcHeight));
  const bottom = Math.max(
    0,
    Math.min(settings.bottomMargin || 0, srcHeight - top)
  );

  // When the target is smaller than the borders, shrink the borders
  // proportionally (same behaviour as the Panel Sprite object).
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

  const draw = (sx, sy, sw, sh, dx, dy, dw, dh) => {
    if (sw <= 0 || sh <= 0 || dw <= 0 || dh <= 0) return;
    context.drawImage(image, sx, sy, sw, sh, dx, dy, dw, dh);
  };

  const drawRepeated = (sx, sy, sw, sh, dx, dy, dw, dh, axis) => {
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

  const drawSlice = (sx, sy, sw, sh, dx, dy, dw, dh, axis) => {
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

  // Top-left corner, top edge, top-right corner.
  draw(0, 0, left, top, 0, 0, dstLeft, dstTop);
  drawSlice(left, 0, srcCenterWidth, top, dstLeft, 0, centerWidth, dstTop, 'x');
  draw(srcRightX, 0, right, top, dstRightX, 0, dstRight, dstTop);
  // Left edge, center, right edge.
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
  // Bottom-left corner, bottom edge, bottom-right corner.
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

/** @type {ExtensionModule} */
module.exports = {
  createExtension: function (_, gd) {
    const extension = new gd.PlatformExtension();
    extension
      .setExtensionInformation(
        'Scene3D',
        _('3D'),
        _(
          'Support for 3D in GDevelop: this provides 3D objects and the common features for all 3D objects.'
        ),
        'Florian Rival',
        'MIT'
      )
      .setShortDescription(
        '3D objects (box, model), 3D camera, Z position/rotation/size. Base 3D capability for all objects.'
      )
      .setDimension('3D')
      .setCategory('General');
    extension
      .addInstructionOrExpressionGroupMetadata(_('3D'))
      .setIcon('res/conditions/3d_box.svg');

    extension
      .registerProperty('automaticInstancing')
      .setLabel(_('Enable automatic 3D instancing'))
      .setDescription(
        _(
          'Automatically batch compatible static 3D objects to reduce draw calls.'
        )
      )
      .setType('boolean')
      .setValue('true');

    extension
      .registerProperty('instanceChunkSize')
      .setLabel(_('3D instancing chunk size'))
      .setDescription(
        _(
          'World-space size of each instance batch cell (recommended: 3200–12800).'
        )
      )
      .setType('number')
      .setValue('6400');

    extension
      .registerProperty('maxInstancesPerBatch')
      .setLabel(_('Maximum instances per 3D batch'))
      .setDescription(
        _('Maximum object count in each compatible instance batch (64–8192).')
      )
      .setType('number')
      .setValue('2048');

    {
      const base3D = extension
        .addBehavior(
          'Base3DBehavior',
          _('3D capability'),
          'Object3D',
          _(
            'Common features for all 3D objects: position in 3D space (including the Z axis, in addition to X and Y), size (including depth, in addition to width and height), rotation (on X and Y axis, in addition to the Z axis), scale (including Z axis, in addition to X and Y), flipping (on Z axis, in addition to horizontal (Y)/vertical (X) flipping).'
          ),
          '',
          'res/conditions/3d_box.svg',
          'Base3DBehavior',
          new gd.Behavior(),
          new gd.BehaviorsSharedData()
        )
        .setHidden()
        .setIncludeFile('Extensions/3D/Base3DBehavior.js');

      base3D
        .addExpressionAndConditionAndAction(
          'number',
          'Z',
          _('Z (elevation)'),
          _('the Z position (the "elevation")'),
          _('the Z position'),
          _('Position'),
          'res/conditions/3d_box.svg'
        )
        .addParameter('object', _('3D object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Base3DBehavior')
        .useStandardParameters('number', gd.ParameterOptions.makeNewOptions())
        .setFunctionName('setZ')
        .setGetter('getZ');

      base3D
        .addExpressionAndConditionAndAction(
          'number',
          'CenterZ',
          _('Center Z position'),
          _('the Z position of the center of rotation'),
          _('the Z position of the center'),
          _('Position ❯ Center'),
          'res/conditions/3d_box.svg'
        )
        .addParameter('object', _('3D object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Base3DBehavior')
        .useStandardParameters('number', gd.ParameterOptions.makeNewOptions())
        .setFunctionName('setCenterZInScene')
        .setGetter('getCenterZInScene');

      base3D
        .addExpressionAndConditionAndAction(
          'number',
          'Depth',
          _('Depth (size on Z axis)'),
          _('the depth (size on Z axis)'),
          _('the depth'),
          _('Size'),
          'res/conditions/3d_box.svg'
        )
        .addParameter('object', _('3D object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Base3DBehavior')
        .useStandardParameters('number', gd.ParameterOptions.makeNewOptions())
        .setFunctionName('setDepth')
        .setGetter('getDepth');

      base3D
        .addExpressionAndConditionAndAction(
          'number',
          'ScaleZ',
          _('Scale on Z axis'),
          _('the scale on Z axis of an object (default scale is 1)'),
          _('the scale on Z axis scale'),
          _('Size'),
          'res/conditions/3d_box.svg'
        )
        .addParameter('object', _('3D object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Base3DBehavior')
        .useStandardParameters(
          'number',
          gd.ParameterOptions.makeNewOptions().setDescription(
            _('Scale (1 by default)')
          )
        )
        .markAsAdvanced()
        .setFunctionName('setScaleZ')
        .setGetter('getScaleZ');

      base3D
        .addScopedAction(
          'FlipZ',
          _('Flip the object on Z'),
          _('Flip the object on Z axis'),
          _('Flip on Z axis _PARAM0_: _PARAM2_'),
          _('Effects'),
          'res/conditions/3d_box.svg',
          'res/conditions/3d_box.svg'
        )
        .addParameter('object', _('3D object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Base3DBehavior')
        .addParameter('yesorno', _('Activate flipping'))
        .markAsSimple()
        .setFunctionName('flipZ');

      base3D
        .addScopedCondition(
          'FlippedZ',
          _('Flipped on Z'),
          _('Check if the object is flipped on Z axis'),
          _('_PARAM0_ is flipped on Z axis'),
          _('Effects'),
          'res/conditions/3d_box.svg',
          'res/conditions/3d_box.svg'
        )
        .addParameter('object', _('3D object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Base3DBehavior')
        .setFunctionName('isFlippedZ');

      base3D
        .addExpressionAndConditionAndAction(
          'number',
          'RotationX',
          _('Rotation on X axis'),
          _('the rotation on X axis'),
          _('the rotation on X axis'),
          _('Angle'),
          'res/conditions/3d_box.svg'
        )
        .addParameter('object', _('3D object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Base3DBehavior')
        .useStandardParameters(
          'number',
          gd.ParameterOptions.makeNewOptions().setDescription(
            _('Angle (in degrees)')
          )
        )
        .setFunctionName('setRotationX')
        .setGetter('getRotationX');

      base3D
        .addExpressionAndConditionAndAction(
          'number',
          'RotationY',
          _('Rotation on Y axis'),
          _('the rotation on Y axis'),
          _('the rotation on Y axis'),
          _('Angle'),
          'res/conditions/3d_box.svg'
        )
        .addParameter('object', _('3D object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Base3DBehavior')
        .useStandardParameters(
          'number',
          gd.ParameterOptions.makeNewOptions().setDescription(
            _('Angle (in degrees)')
          )
        )
        .setFunctionName('setRotationY')
        .setGetter('getRotationY');

      base3D
        .addScopedAction(
          'TurnAroundX',
          _('Turn around X axis'),
          _(
            "Turn the object around X axis. This axis doesn't move with the object rotation."
          ),
          _('Turn _PARAM0_ from _PARAM2_° around X axis'),
          _('Angle'),
          'res/conditions/3d_box.svg',
          'res/conditions/3d_box.svg'
        )
        .addParameter('object', _('3D object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Base3DBehavior')
        .addParameter('number', _('Angle to add (in degrees)'), '', false)
        .markAsAdvanced()
        .setFunctionName('turnAroundX');

      base3D
        .addScopedAction(
          'TurnAroundY',
          _('Turn around Y axis'),
          _(
            "Turn the object around Y axis. This axis doesn't move with the object rotation."
          ),
          _('Turn _PARAM0_ from _PARAM2_° around Y axis'),
          _('Angle'),
          'res/conditions/3d_box.svg',
          'res/conditions/3d_box.svg'
        )
        .addParameter('object', _('3D object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Base3DBehavior')
        .addParameter('number', _('Angle to add (in degrees)'), '', false)
        .markAsAdvanced()
        .setFunctionName('turnAroundY');

      base3D
        .addScopedAction(
          'TurnAroundZ',
          _('Turn around Z axis'),
          _(
            "Turn the object around Z axis. This axis doesn't move with the object rotation."
          ),
          _('Turn _PARAM0_ from _PARAM2_° around Z axis'),
          _('Angle'),
          'res/conditions/3d_box.svg',
          'res/conditions/3d_box.svg'
        )
        .addParameter('object', _('3D object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Base3DBehavior')
        .addParameter('number', _('Angle to add (in degrees)'), '', false)
        .markAsAdvanced()
        .setFunctionName('turnAroundZ');

      base3D
        .addExpression(
          'DistanceToPosition3D',
          _('Distance between an object and a position (3D)'),
          _(
            'Return the distance between the center of the object and a position, on the X, Y and Z axes. To ignore Z, use ‘Distance between an object and a position (2D)’.'
          ),
          _('Position'),
          'res/conditions/3d_box.svg'
        )
        .addParameter('object', _('3D object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Base3DBehavior')
        .addParameter('number', _('X position'), '', false)
        .addParameter('number', _('Y position'), '', false)
        .addParameter('number', _('Z position'), '', false)
        .setFunctionName('getDistanceToPosition3D');

      base3D
        .addExpression(
          'Distance3D',
          _('Distance between two objects (3D)'),
          _(
            'Return the distance between the centers of the object and another object, on the X, Y and Z axes (a 2D object is at a Z of 0). To ignore Z, use ‘Distance between two objects (2D)’.'
          ),
          _('Position'),
          'res/conditions/3d_box.svg'
        )
        .addParameter('object', _('3D object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Base3DBehavior')
        .addParameter('objectPtr', _('Other object'), '', false)
        .setFunctionName('getDistanceToObject3D');

      base3D
        .addExpression(
          'ForwardX',
          _('Forward vector X component'),
          _('Return the object forward vector X component.'),
          _('Object basis'),
          'res/conditions/3d_box.svg'
        )
        .addParameter('object', _('3D object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Base3DBehavior')
        .setFunctionName('getForwardX');

      base3D
        .addExpression(
          'ForwardY',
          _('Forward vector Y component'),
          _('Return the object forward vector Y component.'),
          _('Object basis'),
          'res/conditions/3d_box.svg'
        )
        .addParameter('object', _('3D object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Base3DBehavior')
        .setFunctionName('getForwardY');

      base3D
        .addExpression(
          'ForwardZ',
          _('Forward vector Z component'),
          _('Return the object forward vector Z component.'),
          _('Object basis'),
          'res/conditions/3d_box.svg'
        )
        .addParameter('object', _('3D object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Base3DBehavior')
        .setFunctionName('getForwardZ');

      base3D
        .addExpression(
          'UpX',
          _('Up vector X component'),
          _('Return the object up vector X component.'),
          _('Object basis'),
          'res/conditions/3d_box.svg'
        )
        .addParameter('object', _('3D object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Base3DBehavior')
        .setFunctionName('getUpX');

      base3D
        .addExpression(
          'UpY',
          _('Up vector Y component'),
          _('Return the object up vector Y component.'),
          _('Object basis'),
          'res/conditions/3d_box.svg'
        )
        .addParameter('object', _('3D object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Base3DBehavior')
        .setFunctionName('getUpY');

      base3D
        .addExpression(
          'UpZ',
          _('Up vector Z component'),
          _('Return the object up vector Z component.'),
          _('Object basis'),
          'res/conditions/3d_box.svg'
        )
        .addParameter('object', _('3D object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Base3DBehavior')
        .setFunctionName('getUpZ');

      base3D
        .addExpression(
          'RightX',
          _('Right vector X component'),
          _('Return the object right vector X component.'),
          _('Object basis'),
          'res/conditions/3d_box.svg'
        )
        .addParameter('object', _('3D object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Base3DBehavior')
        .setFunctionName('getRightX');

      base3D
        .addExpression(
          'RightY',
          _('Right vector Y component'),
          _('Return the object right vector Y component.'),
          _('Object basis'),
          'res/conditions/3d_box.svg'
        )
        .addParameter('object', _('3D object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Base3DBehavior')
        .setFunctionName('getRightY');

      base3D
        .addExpression(
          'RightZ',
          _('Right vector Z component'),
          _('Return the object right vector Z component.'),
          _('Object basis'),
          'res/conditions/3d_box.svg'
        )
        .addParameter('object', _('3D object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Base3DBehavior')
        .setFunctionName('getRightZ');
    }

    {
      const object = extension
        .addObject(
          'Model3DObject',
          _('3D Model'),
          _('An animated 3D model, useful for most elements of a 3D game.'),
          'JsPlatform/Extensions/3d_model.svg',
          new gd.Model3DObjectConfiguration()
        )
        .setCategory('General')
        .setHelpPath('/objects/3d-model')
        // Effects are unsupported because the object is not rendered with PIXI.
        .addDefaultBehavior('ResizableCapability::ResizableBehavior')
        .addDefaultBehavior('ScalableCapability::ScalableBehavior')
        .addDefaultBehavior('FlippableCapability::FlippableBehavior')
        .addDefaultBehavior('AnimatableCapability::AnimatableBehavior')
        .addDefaultBehavior('Scene3D::Base3DBehavior')
        .markAsRenderedIn3D()
        .setIncludeFile('Extensions/3D/A_RuntimeObject3D.js')
        .addIncludeFile('Extensions/3D/A_RuntimeObject3DRenderer.js')
        .addIncludeFile('Extensions/3D/Model3DRuntimeObject.js')
        .addIncludeFile('Extensions/3D/Model3DRuntimeObject3DRenderer.js');

      // Properties expressions/conditions/actions:

      // Deprecated
      object
        .addExpressionAndConditionAndAction(
          'number',
          'Z',
          _('Z (elevation)'),
          _('the Z position (the "elevation")'),
          _('the Z position'),
          _('Position'),
          'res/conditions/3d_box.svg'
        )
        .addParameter('object', _('3D model'), 'Model3DObject', false)
        .useStandardParameters('number', gd.ParameterOptions.makeNewOptions())
        .setHidden()
        .setFunctionName('setZ')
        .setGetter('getZ');

      // Deprecated
      object
        .addExpressionAndConditionAndAction(
          'number',
          'Depth',
          _('Depth (size on Z axis)'),
          _('the depth (size on Z axis)'),
          _('the depth'),
          _('Size'),
          'res/conditions/3d_box.svg'
        )
        .addParameter('object', _('3D model'), 'Model3DObject', false)
        .useStandardParameters('number', gd.ParameterOptions.makeNewOptions())
        .setHidden()
        .setFunctionName('setDepth')
        .setGetter('getDepth');

      // Deprecated
      object
        .addScopedAction(
          'SetWidth',
          _('Width'),
          _('Change the width of an object.'),
          _('the width'),
          _('Size'),
          'res/actions/scaleWidth24_black.png',
          'res/actions/scaleWidth_black.png'
        )
        .addParameter('object', _('3D model'), 'Model3DObject', false)
        .useStandardOperatorParameters(
          'number',
          gd.ParameterOptions.makeNewOptions()
        )
        .setHidden()
        .markAsAdvanced()
        .setFunctionName('setWidth')
        .setGetter('getWidth');

      // Deprecated
      object
        .addScopedCondition(
          'Width',
          _('Width'),
          _('Compare the width of an object.'),
          _('the width'),
          _('Size'),
          'res/actions/scaleWidth24_black.png',
          'res/actions/scaleWidth_black.png'
        )
        .addParameter('object', _('3D model'), 'Model3DObject', false)
        .useStandardRelationalOperatorParameters(
          'number',
          gd.ParameterOptions.makeNewOptions()
        )
        .setHidden()
        .markAsAdvanced()
        .setFunctionName('getWidth');

      // Deprecated
      object
        .addScopedAction(
          'SetHeight',
          _('Height'),
          _('Change the height of an object.'),
          _('the height'),
          _('Size'),
          'res/actions/scaleHeight24_black.png',
          'res/actions/scaleHeight_black.png'
        )
        .addParameter('object', _('3D model'), 'Model3DObject', false)
        .useStandardOperatorParameters(
          'number',
          gd.ParameterOptions.makeNewOptions()
        )
        .setHidden()
        .markAsAdvanced()
        .setFunctionName('setHeight')
        .setGetter('getHeight');

      // Deprecated
      object
        .addScopedCondition(
          'Height',
          _('Height'),
          _('Compare the height of an object.'),
          _('the height'),
          _('Size'),
          'res/actions/scaleHeight24_black.png',
          'res/actions/scaleHeight_black.png'
        )
        .addParameter('object', _('3D model'), 'Model3DObject', false)
        .useStandardRelationalOperatorParameters(
          'number',
          gd.ParameterOptions.makeNewOptions()
        )
        .setHidden()
        .markAsAdvanced()
        .setFunctionName('getHeight');

      // Deprecated
      object
        .addExpressionAndConditionAndAction(
          'number',
          'Height',
          _('Height'),
          _('the height'),
          _('the height'),
          _('Size'),
          'res/actions/scaleHeight24_black.png'
        )
        .addParameter('object', _('3D model'), 'Model3DObject', false)
        .useStandardParameters('number', gd.ParameterOptions.makeNewOptions())
        .setHidden()
        .setFunctionName('setHeight')
        .setGetter('getHeight');

      // Deprecated
      object
        .addScopedAction(
          'Scale',
          _('Scale'),
          _('Modify the scale of the specified object.'),
          _('the scale'),
          _('Size'),
          'res/actions/scale24_black.png',
          'res/actions/scale_black.png'
        )
        .addParameter('object', _('3D model'), 'Model3DObject', false)
        .useStandardOperatorParameters(
          'number',
          gd.ParameterOptions.makeNewOptions().setDescription(
            _('Scale (1 by default)')
          )
        )
        .setHidden()
        .markAsAdvanced()
        .setFunctionName('setScale')
        .setGetter('getScale');

      // Deprecated
      object
        .addExpressionAndConditionAndAction(
          'number',
          'ScaleX',
          _('Scale on X axis'),
          _("the width's scale of an object"),
          _("the width's scale"),
          _('Size'),
          'res/actions/scaleWidth24_black.png'
        )
        .addParameter('object', _('3D model'), 'Model3DObject', false)
        .useStandardParameters(
          'number',
          gd.ParameterOptions.makeNewOptions().setDescription(
            _('Scale (1 by default)')
          )
        )
        .setHidden()
        .markAsAdvanced()
        .setFunctionName('setScaleX')
        .setGetter('getScaleX');

      // Deprecated
      object
        .addExpressionAndConditionAndAction(
          'number',
          'ScaleY',
          _('Scale on Y axis'),
          _("the height's scale of an object"),
          _("the height's scale"),
          _('Size'),
          'res/actions/scaleHeight24_black.png'
        )
        .addParameter('object', _('3D model'), 'Model3DObject', false)
        .useStandardParameters(
          'number',
          gd.ParameterOptions.makeNewOptions().setDescription(
            _('Scale (1 by default)')
          )
        )
        .setHidden()
        .markAsAdvanced()
        .setFunctionName('setScaleY')
        .setGetter('getScaleY');

      // Deprecated
      object
        .addExpressionAndConditionAndAction(
          'number',
          'ScaleZ',
          _('Scale on Z axis'),
          _("the depth's scale of an object"),
          _("the depth's scale"),
          _('Size'),
          'res/conditions/3d_box.svg'
        )
        .addParameter('object', _('3D model'), 'Model3DObject', false)
        .useStandardParameters(
          'number',
          gd.ParameterOptions.makeNewOptions().setDescription(
            _('Scale (1 by default)')
          )
        )
        .markAsAdvanced()
        .setHidden()
        .setFunctionName('setScaleZ')
        .setGetter('getScaleZ');

      // Deprecated
      object
        .addScopedAction(
          'FlipX',
          _('Flip the object horizontally'),
          _('Flip the object horizontally'),
          _('Flip horizontally _PARAM0_: _PARAM1_'),
          _('Effects'),
          'res/actions/flipX24.png',
          'res/actions/flipX.png'
        )
        .addParameter('object', _('3D model'), 'Model3DObject', false)
        .addParameter('yesorno', _('Activate flipping'))
        .setHidden()
        .markAsSimple()
        .setFunctionName('flipX');

      // Deprecated
      object
        .addScopedAction(
          'FlipY',
          _('Flip the object vertically'),
          _('Flip the object vertically'),
          _('Flip vertically _PARAM0_: _PARAM1_'),
          _('Effects'),
          'res/actions/flipY24.png',
          'res/actions/flipY.png'
        )
        .addParameter('object', _('3D model'), 'Model3DObject', false)
        .addParameter('yesorno', _('Activate flipping'))
        .setHidden()
        .markAsSimple()
        .setFunctionName('flipY');

      // Deprecated
      object
        .addScopedAction(
          'FlipZ',
          _('Flip the object on Z'),
          _('Flip the object on Z axis'),
          _('Flip on Z axis _PARAM0_: _PARAM1_'),
          _('Effects'),
          'res/conditions/3d_box.svg',
          'res/conditions/3d_box.svg'
        )
        .addParameter('object', _('3D model'), 'Model3DObject', false)
        .addParameter('yesorno', _('Activate flipping'))
        .markAsSimple()
        .setHidden()
        .setFunctionName('flipZ');

      // Deprecated
      object
        .addScopedCondition(
          'FlippedX',
          _('Horizontally flipped'),
          _('Check if the object is horizontally flipped'),
          _('_PARAM0_ is horizontally flipped'),
          _('Effects'),
          'res/actions/flipX24.png',
          'res/actions/flipX.png'
        )
        .addParameter('object', _('3D model'), 'Model3DObject', false)
        .setHidden()
        .setFunctionName('isFlippedX');

      // Deprecated
      object
        .addScopedCondition(
          'FlippedY',
          _('Vertically flipped'),
          _('Check if the object is vertically flipped'),
          _('_PARAM0_ is vertically flipped'),
          _('Effects'),
          'res/actions/flipY24.png',
          'res/actions/flipY.png'
        )
        .addParameter('object', _('3D model'), 'Model3DObject', false)
        .setHidden()
        .setFunctionName('isFlippedY');

      // Deprecated
      object
        .addScopedCondition(
          'FlippedZ',
          _('Flipped on Z'),
          _('Check if the object is flipped on Z axis'),
          _('_PARAM0_ is flipped on Z axis'),
          _('Effects'),
          'res/conditions/3d_box.svg',
          'res/conditions/3d_box.svg'
        )
        .addParameter('object', _('3D model'), 'Model3DObject', false)
        .setHidden()
        .setFunctionName('isFlippedZ');

      // Deprecated
      object
        .addExpressionAndConditionAndAction(
          'number',
          'RotationX',
          _('Rotation on X axis'),
          _('the rotation on X axis'),
          _('the rotation on X axis'),
          _('Angle'),
          'res/conditions/3d_box.svg'
        )
        .addParameter('object', _('3D model'), 'Model3DObject', false)
        .useStandardParameters(
          'number',
          gd.ParameterOptions.makeNewOptions().setDescription(
            _('Angle (in degrees)')
          )
        )
        .setHidden()
        .setFunctionName('setRotationX')
        .setGetter('getRotationX');

      // Deprecated
      object
        .addExpressionAndConditionAndAction(
          'number',
          'RotationY',
          _('Rotation on Y axis'),
          _('the rotation on Y axis'),
          _('the rotation on Y axis'),
          _('Angle'),
          'res/conditions/3d_box.svg'
        )
        .addParameter('object', _('3D model'), 'Model3DObject', false)
        .useStandardParameters(
          'number',
          gd.ParameterOptions.makeNewOptions().setDescription(
            _('Angle (in degrees)')
          )
        )
        .setHidden()
        .setFunctionName('setRotationY')
        .setGetter('getRotationY');

      // Deprecated
      object
        .addScopedAction(
          'TurnAroundX',
          _('Turn around X axis'),
          _(
            "Turn the object around X axis. This axis doesn't move with the object rotation."
          ),
          _('Turn _PARAM0_ from _PARAM1_° around X axis'),
          _('Angle'),
          'res/conditions/3d_box.svg',
          'res/conditions/3d_box.svg'
        )
        .addParameter('object', _('3D model'), 'Model3DObject', false)
        .addParameter('number', _('Angle to add (in degrees)'), '', false)
        .markAsAdvanced()
        .setHidden()
        .setFunctionName('turnAroundX');

      // Deprecated
      object
        .addScopedAction(
          'TurnAroundY',
          _('Turn around Y axis'),
          _(
            "Turn the object around Y axis. This axis doesn't move with the object rotation."
          ),
          _('Turn _PARAM0_ from _PARAM1_° around Y axis'),
          _('Angle'),
          'res/conditions/3d_box.svg',
          'res/conditions/3d_box.svg'
        )
        .addParameter('object', _('3D model'), 'Model3DObject', false)
        .addParameter('number', _('Angle to add (in degrees)'), '', false)
        .markAsAdvanced()
        .setHidden()
        .setFunctionName('turnAroundY');

      // Deprecated
      object
        .addScopedAction(
          'TurnAroundZ',
          _('Turn around Z axis'),
          _(
            "Turn the object around Z axis. This axis doesn't move with the object rotation."
          ),
          _('Turn _PARAM0_ from _PARAM1_° around Z axis'),
          _('Angle'),
          'res/conditions/3d_box.svg',
          'res/conditions/3d_box.svg'
        )
        .addParameter('object', _('3D model'), 'Model3DObject', false)
        .addParameter('number', _('Angle to add (in degrees)'), '', false)
        .markAsAdvanced()
        .setHidden()
        .setFunctionName('turnAroundZ');

      // Deprecated
      object
        .addExpressionAndConditionAndAction(
          'number',
          'Animation',
          _('Animation (by number)'),
          _(
            'the number of the animation played by the object (the number from the animations list)'
          ),
          _('the number of the animation'),
          _('Animations and images'),
          'res/actions/animation24.png'
        )
        .addParameter('object', _('3D model'), 'Model3DObject', false)
        .useStandardParameters('number', gd.ParameterOptions.makeNewOptions())
        .markAsSimple()
        .setHidden()
        .setFunctionName('setAnimationIndex')
        .setGetter('getAnimationIndex');

      // Deprecated
      object
        .addExpressionAndConditionAndAction(
          'string',
          'AnimationName',
          _('Animation (by name)'),
          _('the animation played by the object'),
          _('the animation'),
          _('Animations and images'),
          'res/actions/animation24.png'
        )
        .addParameter('object', _('3D model'), 'Model3DObject', false)
        .useStandardParameters(
          'objectAnimationName',
          gd.ParameterOptions.makeNewOptions().setDescription(
            _('Animation name')
          )
        )
        .markAsAdvanced()
        .setHidden()
        .setFunctionName('setAnimationName')
        .setGetter('getAnimationName');

      // Deprecated
      object
        .addAction(
          'PauseAnimation',
          _('Pause the animation'),
          _('Pause the animation of the object'),
          _('Pause the animation of _PARAM0_'),
          _('Animations and images'),
          'res/actions/animation24.png',
          'res/actions/animation.png'
        )
        .addParameter('object', _('3D model'), 'Model3DObject', false)
        .markAsSimple()
        .setHidden()
        .setFunctionName('pauseAnimation');

      // Deprecated
      object
        .addAction(
          'ResumeAnimation',
          _('Resume the animation'),
          _('Resume the animation of the object'),
          _('Resume the animation of _PARAM0_'),
          _('Animations and images'),
          'res/actions/animation24.png',
          'res/actions/animation.png'
        )
        .addParameter('object', _('3D model'), 'Model3DObject', false)
        .markAsSimple()
        .setHidden()
        .setFunctionName('resumeAnimation');

      // Deprecated
      object
        .addExpressionAndConditionAndAction(
          'number',
          'AnimationSpeedScale',
          _('Animation speed scale'),
          _(
            'the animation speed scale (1 = the default speed, >1 = faster and <1 = slower)'
          ),
          _('the animation speed scale'),
          _('Animations and images'),
          'res/actions/animation24.png'
        )
        .addParameter('object', _('3D model'), 'Model3DObject', false)
        .useStandardParameters(
          'number',
          gd.ParameterOptions.makeNewOptions().setDescription(_('Speed scale'))
        )
        .markAsSimple()
        .setHidden()
        .setFunctionName('setAnimationSpeedScale')
        .setGetter('getAnimationSpeedScale');

      // Deprecated
      object
        .addCondition(
          'IsAnimationPaused',
          _('Animation paused'),
          _('Check if the animation of an object is paused.'),
          _('The animation of _PARAM0_ is paused'),
          _('Animations and images'),
          'res/conditions/animation24.png',
          'res/conditions/animation.png'
        )
        .addParameter('object', _('3D model'), 'Model3DObject', false)
        .markAsSimple()
        .setHidden()
        .setFunctionName('isAnimationPaused');

      // Deprecated
      object
        .addCondition(
          'HasAnimationEnded',
          _('Animation finished'),
          _(
            'Check if the animation being played by the Sprite object is finished.'
          ),
          _('The animation of _PARAM0_ is finished'),
          _('Animations and images'),
          'res/conditions/animation24.png',
          'res/conditions/animation.png'
        )
        .addParameter('object', _('3D model'), 'Model3DObject', false)
        .markAsSimple()
        .setHidden()
        .setFunctionName('hasAnimationEnded');

      object
        .addScopedAction(
          'SetCrossfadeDuration',
          _('Set crossfade duration'),
          _('Set the crossfade duration when switching to a new animation.'),
          _('Set crossfade duration of _PARAM0_ to _PARAM1_ seconds'),
          _('Animations and images'),
          'res/conditions/animation24.png',
          'res/conditions/animation.png'
        )
        .addParameter('object', _('3D model'), 'Model3DObject', false)
        .addParameter('number', _('Crossfade duration (in seconds)'), '', false)
        .setFunctionName('setCrossfadeDuration');
    }

    const Cube3DObject = new gd.ObjectJsImplementation();
    Cube3DObject.updateProperty = function (propertyName, newValue) {
      const objectContent = this.content;
      if (propertyName === 'allowInstancing') {
        objectContent.allowInstancing =
          newValue !== '0' && newValue !== 'false';
        return true;
      }
      if (
        propertyName === 'width' ||
        propertyName === 'height' ||
        propertyName === 'depth'
      ) {
        objectContent[propertyName] = parseFloat(newValue);
        return true;
      }
      if (propertyName === 'tileScale') {
        const newTileScale = parseFloat(newValue);
        objectContent.tileScale =
          isNaN(newTileScale) || newTileScale <= 0 ? 1 : newTileScale;
        return true;
      }
      if (
        cube3DPanelSpriteNumberSuffixes.some((suffix) =>
          propertyName.endsWith('FacePanelSprite' + suffix)
        )
      ) {
        const parsedValue = parseFloat(newValue);
        const isSize =
          propertyName.endsWith('FacePanelSpriteDefaultWidth') ||
          propertyName.endsWith('FacePanelSpriteDefaultHeight');
        const fallback = isSize ? 32 : 0;
        objectContent[propertyName] = isNaN(parsedValue)
          ? fallback
          : parsedValue;
        return true;
      }
      // "Tile" and "Panel sprite" are mutually exclusive for each face.
      for (const faceName of cube3DFaceNames) {
        const panelSpriteProperty = faceName + 'FacePanelSpriteEnabled';
        const repeatProperty = faceName + 'FaceResourceRepeat';
        if (propertyName === faceName + 'FacePanelSpriteRepeat') {
          objectContent[propertyName] = newValue === '1';
          return true;
        }
        if (propertyName === panelSpriteProperty) {
          const enabled = newValue === '1';
          objectContent[panelSpriteProperty] = enabled;
          if (enabled) objectContent[repeatProperty] = false;
          return true;
        }
        if (propertyName === repeatProperty) {
          const enabled = newValue === '1';
          objectContent[repeatProperty] = enabled;
          if (enabled) objectContent[panelSpriteProperty] = false;
          return true;
        }
      }
      if (propertyName === 'facesOrientation') {
        const normalizedValue = newValue.toUpperCase();
        if (normalizedValue === 'Y' || normalizedValue === 'Z') {
          objectContent.facesOrientation = normalizedValue;
          return true;
        }
        return false;
      }
      if (propertyName === 'backFaceUpThroughWhichAxisRotation') {
        const normalizedValue = newValue.toUpperCase();
        if (normalizedValue === 'X' || normalizedValue === 'Y') {
          objectContent.backFaceUpThroughWhichAxisRotation = normalizedValue;
          return true;
        }
        return false;
      }
      if (propertyName === 'materialType') {
        const normalizedValue = newValue.toLowerCase();
        if (normalizedValue === 'basic') {
          objectContent.materialType = 'Basic';
          return true;
        }
        if (normalizedValue === 'standardwithoutmetalness') {
          objectContent.materialType = 'StandardWithoutMetalness';
          return true;
        }
        return false;
      }
      if (
        propertyName === 'frontFaceResourceName' ||
        propertyName === 'backFaceResourceName' ||
        propertyName === 'leftFaceResourceName' ||
        propertyName === 'rightFaceResourceName' ||
        propertyName === 'topFaceResourceName' ||
        propertyName === 'bottomFaceResourceName' ||
        propertyName === 'tint'
      ) {
        objectContent[propertyName] = newValue;
        return true;
      }
      if (
        propertyName === 'frontFaceVisible' ||
        propertyName === 'backFaceVisible' ||
        propertyName === 'leftFaceVisible' ||
        propertyName === 'rightFaceVisible' ||
        propertyName === 'topFaceVisible' ||
        propertyName === 'bottomFaceVisible' ||
        propertyName === 'enableTextureTransparency' ||
        propertyName === 'isCastingShadow' ||
        propertyName === 'isReceivingShadow'
      ) {
        objectContent[propertyName] = newValue === '1';
        return true;
      }

      return false;
    };
    Cube3DObject.getProperties = function () {
      const objectProperties = new gd.MapStringPropertyDescriptor();
      const objectContent = this.content;
      const facesGroup = _('Textures') + ' > ' + _('Faces');
      const tilingGroup = _('Textures') + ' > ' + _('Tiling');

      objectProperties
        .getOrCreate('allowInstancing')
        .setValue(objectContent.allowInstancing === false ? 'false' : 'true')
        .setType('boolean')
        .setLabel(_('Allow automatic instancing'))
        .setDescription(
          _(
            'When enabled, compatible static cubes can be rendered together to reduce draw calls.'
          )
        )
        .setGroup(_('Performance'));

      objectProperties
        .getOrCreate('enableTextureTransparency')
        .setValue(objectContent.enableTextureTransparency ? 'true' : 'false')
        .setType('boolean')
        .setLabel(_('Enable texture transparency'))
        .setDescription(
          _(
            'Enabling texture transparency has an impact on rendering performance.'
          )
        )
        .setGroup(_('Textures'));

      objectProperties
        .getOrCreate('facesOrientation')
        .setValue(objectContent.facesOrientation || 'Y')
        .setType('choice')
        .addChoice('Y', 'Y')
        .addChoice('Z', 'Z')
        .setLabel(_('Faces orientation'))
        .setDescription(
          _(
            'The top of each image can touch the **top face** (Y) or the **front face** (Z).'
          )
        )
        .setGroup(_('Face orientation'))
        .setAdvanced(true);

      objectProperties
        .getOrCreate('width')
        .setValue((objectContent.width || 0).toString())
        .setType('number')
        .setLabel(_('Width'))
        .setMeasurementUnit(gd.MeasurementUnit.getPixel())
        .setGroup(_('Default size'));

      objectProperties
        .getOrCreate('height')
        .setValue((objectContent.height || 0).toString())
        .setType('number')
        .setLabel(_('Height'))
        .setMeasurementUnit(gd.MeasurementUnit.getPixel())
        .setGroup(_('Default size'));

      objectProperties
        .getOrCreate('depth')
        .setValue((objectContent.depth || 0).toString())
        .setType('number')
        .setLabel(_('Depth'))
        .setMeasurementUnit(gd.MeasurementUnit.getPixel())
        .setGroup(_('Default size'));
      objectProperties
        .getOrCreate('tint')
        .setValue(objectContent.tint || '255;255;255')
        .setType('Color')
        .setLabel(_('Tint'))
        .setGroup(_('Textures'));

      objectProperties
        .getOrCreate('frontFaceResourceName')
        .setValue(objectContent.frontFaceResourceName || '')
        .setType('resource')
        .addExtraInfo('image')
        .setLabel(_('Front face'))
        .setGroup(facesGroup);

      objectProperties
        .getOrCreate('backFaceResourceName')
        .setValue(objectContent.backFaceResourceName || '')
        .setType('resource')
        .addExtraInfo('image')
        .setLabel(_('Back face'))
        .setGroup(facesGroup);

      objectProperties
        .getOrCreate('backFaceUpThroughWhichAxisRotation')
        .setValue(objectContent.backFaceUpThroughWhichAxisRotation || 'X')
        .setType('choice')
        .addChoice('X', 'X')
        .addChoice('Y', 'Y')
        .setLabel(_('Back face orientation'))
        .setDescription(
          _(
            'The top of the image can touch the **top face** (Y) or the **bottom face** (X).'
          )
        )
        .setGroup(_('Face orientation'))
        .setAdvanced(true);

      objectProperties
        .getOrCreate('leftFaceResourceName')
        .setValue(objectContent.leftFaceResourceName || '')
        .setType('resource')
        .addExtraInfo('image')
        .setLabel(_('Left face'))
        .setGroup(facesGroup);

      objectProperties
        .getOrCreate('rightFaceResourceName')
        .setValue(objectContent.rightFaceResourceName || '')
        .setType('resource')
        .addExtraInfo('image')
        .setLabel(_('Right face'))
        .setGroup(facesGroup);

      objectProperties
        .getOrCreate('topFaceResourceName')
        .setValue(objectContent.topFaceResourceName || '')
        .setType('resource')
        .addExtraInfo('image')
        .setLabel(_('Top face'))
        .setGroup(facesGroup);

      objectProperties
        .getOrCreate('bottomFaceResourceName')
        .setValue(objectContent.bottomFaceResourceName || '')
        .setType('resource')
        .addExtraInfo('image')
        .setLabel(_('Bottom face'))
        .setGroup(facesGroup);

      objectProperties
        .getOrCreate('frontFaceResourceRepeat')
        .setValue(objectContent.frontFaceResourceRepeat ? 'true' : 'false')
        .setType('boolean')
        .setLabel(_('Front face'))
        .setGroup(tilingGroup);

      objectProperties
        .getOrCreate('backFaceResourceRepeat')
        .setValue(objectContent.backFaceResourceRepeat ? 'true' : 'false')
        .setType('boolean')
        .setLabel(_('Back face'))
        .setGroup(tilingGroup);

      objectProperties
        .getOrCreate('leftFaceResourceRepeat')
        .setValue(objectContent.leftFaceResourceRepeat ? 'true' : 'false')
        .setType('boolean')
        .setLabel(_('Left face'))
        .setGroup(tilingGroup);

      objectProperties
        .getOrCreate('rightFaceResourceRepeat')
        .setValue(objectContent.rightFaceResourceRepeat ? 'true' : 'false')
        .setType('boolean')
        .setLabel(_('Right face'))
        .setGroup(tilingGroup);

      objectProperties
        .getOrCreate('topFaceResourceRepeat')
        .setValue(objectContent.topFaceResourceRepeat ? 'true' : 'false')
        .setType('boolean')
        .setLabel(_('Top face'))
        .setGroup(tilingGroup);

      objectProperties
        .getOrCreate('bottomFaceResourceRepeat')
        .setValue(objectContent.bottomFaceResourceRepeat ? 'true' : 'false')
        .setType('boolean')
        .setLabel(_('Bottom face'))
        .setGroup(tilingGroup);

      objectProperties
        .getOrCreate('tileScale')
        .setValue((objectContent.tileScale || 1).toString())
        .setType('number')
        .setLabel(_('Tile scale'))
        .setDescription(
          _(
            'The scale applied to tiled textures. A value of 1 displays them at the same size as in 2D.'
          )
        )
        .setGroup(tilingGroup);

      // Panel sprite (9-slice) settings, independent for each face.
      const panelSpriteFaceTitles = {
        front: _('Front face'),
        back: _('Back face'),
        left: _('Left face'),
        right: _('Right face'),
        top: _('Top face'),
        bottom: _('Bottom face'),
      };
      for (const faceName of cube3DFaceNames) {
        const panelSpriteGroup =
          _('Textures') + ' > ' + panelSpriteFaceTitles[faceName];
        const enabledProperty = faceName + 'FacePanelSpriteEnabled';
        const isEnabled = !!objectContent[enabledProperty];

        objectProperties
          .getOrCreate(enabledProperty)
          .setValue(isEnabled ? 'true' : 'false')
          .setType('boolean')
          .setLabel(_('Panel sprite'))
          .setDescription(
            _(
              'Render this face using 9-slice scaling (like a Panel Sprite). Cannot be used together with Tile.'
            )
          )
          .setGroup(panelSpriteGroup);

        const repeatProperty = faceName + 'FacePanelSpriteRepeat';
        objectProperties
          .getOrCreate(repeatProperty)
          .setValue(objectContent[repeatProperty] ? 'true' : 'false')
          .setType('boolean')
          .setLabel(
            _('Repeat borders and center textures (instead of stretching them)')
          )
          .setGroup(panelSpriteGroup)
          .setHidden(!isEnabled);

        const marginProperties = [
          ['TopMargin', _('Top margin')],
          ['BottomMargin', _('Bottom margin')],
          ['LeftMargin', _('Left margin')],
          ['RightMargin', _('Right margin')],
          ['DefaultWidth', _('Default width (in pixels)')],
          ['DefaultHeight', _('Default height (in pixels)')],
        ];
        for (const [suffix, label] of marginProperties) {
          const propertyName = faceName + 'FacePanelSprite' + suffix;
          const isSize =
            suffix === 'DefaultWidth' || suffix === 'DefaultHeight';
          const defaultValue = isSize ? 32 : 0;
          const value = objectContent[propertyName];
          objectProperties
            .getOrCreate(propertyName)
            .setValue(
              (typeof value === 'number' ? value : defaultValue).toString()
            )
            .setType('number')
            .setLabel(label)
            .setGroup(panelSpriteGroup)
            .setHidden(!isEnabled);
        }
      }

      objectProperties
        .getOrCreate('frontFaceVisible')
        .setValue(objectContent.frontFaceVisible ? 'true' : 'false')
        .setType('boolean')
        .setLabel(_('Front face'))
        .setGroup(_('Face visibility'))
        .setAdvanced(true);

      objectProperties
        .getOrCreate('backFaceVisible')
        .setValue(objectContent.backFaceVisible ? 'true' : 'false')
        .setType('boolean')
        .setLabel(_('Back face'))
        .setGroup(_('Face visibility'))
        .setAdvanced(true);

      objectProperties
        .getOrCreate('leftFaceVisible')
        .setValue(objectContent.leftFaceVisible ? 'true' : 'false')
        .setType('boolean')
        .setLabel(_('Left face'))
        .setGroup(_('Face visibility'))
        .setAdvanced(true);

      objectProperties
        .getOrCreate('rightFaceVisible')
        .setValue(objectContent.rightFaceVisible ? 'true' : 'false')
        .setType('boolean')
        .setLabel(_('Right face'))
        .setGroup(_('Face visibility'))
        .setAdvanced(true);

      objectProperties
        .getOrCreate('topFaceVisible')
        .setValue(objectContent.topFaceVisible ? 'true' : 'false')
        .setType('boolean')
        .setLabel(_('Top face'))
        .setGroup(_('Face visibility'))
        .setAdvanced(true);

      objectProperties
        .getOrCreate('bottomFaceVisible')
        .setValue(objectContent.bottomFaceVisible ? 'true' : 'false')
        .setType('boolean')
        .setLabel(_('Bottom face'))
        .setGroup(_('Face visibility'))
        .setAdvanced(true);

      objectProperties
        .getOrCreate('materialType')
        .setValue(objectContent.materialType || 'StandardWithoutMetalness')
        .setType('choice')
        .addChoice('Basic', _('Basic (no lighting, no shadows)'))
        .addChoice(
          'StandardWithoutMetalness',
          _('Standard (without metalness)')
        )
        .setLabel(_('Material type'))
        .setGroup(_('Lighting'));

      objectProperties
        .getOrCreate('isCastingShadow')
        .setValue(objectContent.isCastingShadow ? 'true' : 'false')
        .setType('boolean')
        .setLabel(_('Shadow casting'))
        .setGroup(_('Lighting'));

      objectProperties
        .getOrCreate('isReceivingShadow')
        .setValue(objectContent.isReceivingShadow ? 'true' : 'false')
        .setType('boolean')
        .setLabel(_('Shadow receiving'))
        .setGroup(_('Lighting'));

      return objectProperties;
    };
    Cube3DObject.content = {
      width: 100,
      height: 100,
      depth: 100,
      enableTextureTransparency: false,
      facesOrientation: 'Y',
      frontFaceResourceName: '',
      backFaceResourceName: '',
      backFaceUpThroughWhichAxisRotation: 'X',
      leftFaceResourceName: '',
      rightFaceResourceName: '',
      topFaceResourceName: '',
      bottomFaceResourceName: '',
      frontFaceVisible: true,
      backFaceVisible: true,
      leftFaceVisible: true,
      rightFaceVisible: true,
      topFaceVisible: true,
      bottomFaceVisible: true,
      frontFaceResourceRepeat: false,
      backFaceResourceRepeat: false,
      leftFaceResourceRepeat: false,
      rightFaceResourceRepeat: false,
      topFaceResourceRepeat: false,
      bottomFaceResourceRepeat: false,
      tileScale: 1,
      materialType: 'StandardWithoutMetalness',
      tint: '255;255;255',
      isCastingShadow: true,
      isReceivingShadow: true,
    };
    // Panel sprite (9-slice) settings, independent for each face. Old projects
    // don't have these fields: they are treated as missing/default everywhere.
    cube3DFaceNames.forEach((faceName) => {
      Cube3DObject.content[faceName + 'FacePanelSpriteEnabled'] = false;
      Cube3DObject.content[faceName + 'FacePanelSpriteRepeat'] = false;
      cube3DPanelSpriteNumberSuffixes.forEach((suffix) => {
        const isSize = suffix === 'DefaultWidth' || suffix === 'DefaultHeight';
        Cube3DObject.content[faceName + 'FacePanelSprite' + suffix] = isSize
          ? 32
          : 0;
      });
    });

    Cube3DObject.updateInitialInstanceProperty = function (
      instance,
      propertyName,
      newValue
    ) {
      return false;
    };

    Cube3DObject.getInitialInstanceProperties = function (instance) {
      const instanceProperties = new gd.MapStringPropertyDescriptor();
      return instanceProperties;
    };

    const object = extension
      .addObject(
        'Cube3DObject',
        _('3D Box'),
        _('A box with images for each face'),
        'JsPlatform/Extensions/3d_box.svg',
        Cube3DObject
      )
      .setCategory('General')
      .setAssetStoreTag('3d cubes')
      .setHelpPath('/objects/3d-box')
      .addPropertyGroup(_('Default size'))
      .addPropertyGroup(_('Textures'))
      .addPropertyGroup(_('Lighting'))
      .addPropertyGroup(_('Face visibility'))
      .addPropertyGroup(_('Face orientation'))
      // Effects are unsupported because the object is not rendered with PIXI.
      .addDefaultBehavior('ResizableCapability::ResizableBehavior')
      .addDefaultBehavior('ScalableCapability::ScalableBehavior')
      .addDefaultBehavior('FlippableCapability::FlippableBehavior')
      .addDefaultBehavior('Scene3D::Base3DBehavior')
      .markAsRenderedIn3D()
      .setIncludeFile('Extensions/3D/A_RuntimeObject3D.js')
      .addIncludeFile('Extensions/3D/A_RuntimeObject3DRenderer.js')
      .addIncludeFile('Extensions/3D/InstanceBatch.js')
      .addIncludeFile('Extensions/3D/InstanceBatcher.js')
      .addIncludeFile('Extensions/3D/Cube3DRuntimeObject.js')
      .addIncludeFile('Extensions/3D/Cube3DRuntimeObjectPixiRenderer.js');

    // Properties expressions/conditions/actions:

    // Deprecated
    object
      .addExpressionAndConditionAndAction(
        'number',
        'Z',
        _('Z (elevation)'),
        _('the Z position (the "elevation")'),
        _('the Z position'),
        _('Position'),
        'res/conditions/3d_box.svg'
      )
      .addParameter('object', _('3D cube'), 'Cube3DObject', false)
      .useStandardParameters('number', gd.ParameterOptions.makeNewOptions())
      .setHidden()
      .setFunctionName('setZ')
      .setGetter('getZ');

    // Deprecated
    object
      .addExpressionAndConditionAndAction(
        'number',
        'Depth',
        _('Depth (size on Z axis)'),
        _('the depth (size on Z axis)'),
        _('the depth'),
        _('Size'),
        'res/conditions/3d_box.svg'
      )
      .addParameter('object', _('3D cube'), 'Cube3DObject', false)
      .useStandardParameters('number', gd.ParameterOptions.makeNewOptions())
      .setHidden()
      .setFunctionName('setDepth')
      .setGetter('getDepth');

    // Deprecated
    object
      .addScopedAction(
        'SetWidth',
        _('Width'),
        _('Change the width of an object.'),
        _('the width'),
        _('Size'),
        'res/actions/scaleWidth24_black.png',
        'res/actions/scaleWidth_black.png'
      )
      .addParameter('object', _('3D cube'), 'Cube3DObject', false)
      .useStandardOperatorParameters(
        'number',
        gd.ParameterOptions.makeNewOptions()
      )
      .setHidden()
      .markAsAdvanced()
      .setFunctionName('setWidth')
      .setGetter('getWidth');

    // Deprecated
    object
      .addScopedCondition(
        'Width',
        _('Width'),
        _('Compare the width of an object.'),
        _('the width'),
        _('Size'),
        'res/actions/scaleWidth24_black.png',
        'res/actions/scaleWidth_black.png'
      )
      .addParameter('object', _('3D cube'), 'Cube3DObject', false)
      .useStandardRelationalOperatorParameters(
        'number',
        gd.ParameterOptions.makeNewOptions()
      )
      .setHidden()
      .markAsAdvanced()
      .setFunctionName('getWidth');

    // Deprecated
    object
      .addScopedAction(
        'SetHeight',
        _('Height'),
        _('Change the height of an object.'),
        _('the height'),
        _('Size'),
        'res/actions/scaleHeight24_black.png',
        'res/actions/scaleHeight_black.png'
      )
      .addParameter('object', _('3D cube'), 'Cube3DObject', false)
      .useStandardOperatorParameters(
        'number',
        gd.ParameterOptions.makeNewOptions()
      )
      .setHidden()
      .markAsAdvanced()
      .setFunctionName('setHeight')
      .setGetter('getHeight');

    // Deprecated
    object
      .addScopedCondition(
        'Height',
        _('Height'),
        _('Compare the height of an object.'),
        _('the height'),
        _('Size'),
        'res/actions/scaleHeight24_black.png',
        'res/actions/scaleHeight_black.png'
      )
      .addParameter('object', _('3D cube'), 'Cube3DObject', false)
      .useStandardRelationalOperatorParameters(
        'number',
        gd.ParameterOptions.makeNewOptions()
      )
      .setHidden()
      .markAsAdvanced()
      .setFunctionName('getHeight');

    // Deprecated
    object
      .addScopedAction(
        'Scale',
        _('Scale'),
        _('Modify the scale of the specified object.'),
        _('the scale'),
        _('Size'),
        'res/actions/scale24_black.png',
        'res/actions/scale_black.png'
      )
      .addParameter('object', _('3D cube'), 'Cube3DObject', false)
      .useStandardOperatorParameters(
        'number',
        gd.ParameterOptions.makeNewOptions().setDescription(
          _('Scale (1 by default)')
        )
      )
      .setHidden()
      .markAsAdvanced()
      .setFunctionName('setScale')
      .setGetter('getScale');

    // Deprecated
    object
      .addExpressionAndConditionAndAction(
        'number',
        'ScaleX',
        _('Scale on X axis'),
        _("the width's scale of an object"),
        _("the width's scale"),
        _('Size'),
        'res/actions/scaleWidth24_black.png'
      )
      .addParameter('object', _('3D cube'), 'Cube3DObject', false)
      .useStandardParameters(
        'number',
        gd.ParameterOptions.makeNewOptions().setDescription(
          _('Scale (1 by default)')
        )
      )
      .setHidden()
      .markAsAdvanced()
      .setFunctionName('setScaleX')
      .setGetter('getScaleX');

    // Deprecated
    object
      .addExpressionAndConditionAndAction(
        'number',
        'ScaleY',
        _('Scale on Y axis'),
        _("the height's scale of an object"),
        _("the height's scale"),
        _('Size'),
        'res/actions/scaleHeight24_black.png'
      )
      .addParameter('object', _('3D cube'), 'Cube3DObject', false)
      .useStandardParameters(
        'number',
        gd.ParameterOptions.makeNewOptions().setDescription(
          _('Scale (1 by default)')
        )
      )
      .setHidden()
      .markAsAdvanced()
      .setFunctionName('setScaleY')
      .setGetter('getScaleY');

    // Deprecated
    object
      .addExpressionAndConditionAndAction(
        'number',
        'ScaleZ',
        _('Scale on Z axis'),
        _("the depth's scale of an object"),
        _("the depth's scale"),
        _('Size'),
        'res/conditions/3d_box.svg'
      )
      .addParameter('object', _('3D cube'), 'Cube3DObject', false)
      .useStandardParameters(
        'number',
        gd.ParameterOptions.makeNewOptions().setDescription(
          _('Scale (1 by default)')
        )
      )
      .markAsAdvanced()
      .setHidden()
      .setFunctionName('setScaleZ')
      .setGetter('getScaleZ');

    // Deprecated
    object
      .addScopedAction(
        'FlipX',
        _('Flip the object horizontally'),
        _('Flip the object horizontally'),
        _('Flip horizontally _PARAM0_: _PARAM1_'),
        _('Effects'),
        'res/actions/flipX24.png',
        'res/actions/flipX.png'
      )
      .addParameter('object', _('3D cube'), 'Cube3DObject', false)
      .addParameter('yesorno', _('Activate flipping'))
      .markAsSimple()
      .setHidden()
      .setFunctionName('flipX');

    // Deprecated
    object
      .addScopedAction(
        'FlipY',
        _('Flip the object vertically'),
        _('Flip the object vertically'),
        _('Flip vertically _PARAM0_: _PARAM1_'),
        _('Effects'),
        'res/actions/flipY24.png',
        'res/actions/flipY.png'
      )
      .addParameter('object', _('3D cube'), 'Cube3DObject', false)
      .addParameter('yesorno', _('Activate flipping'))
      .markAsSimple()
      .setHidden()
      .setFunctionName('flipY');

    // Deprecated
    object
      .addScopedAction(
        'FlipZ',
        _('Flip the object on Z'),
        _('Flip the object on Z axis'),
        _('Flip on Z axis _PARAM0_: _PARAM1_'),
        _('Effects'),
        'res/conditions/3d_box.svg',
        'res/conditions/3d_box.svg'
      )
      .addParameter('object', _('3D cube'), 'Cube3DObject', false)
      .addParameter('yesorno', _('Activate flipping'))
      .markAsSimple()
      .setHidden()
      .setFunctionName('flipZ');

    // Deprecated
    object
      .addScopedCondition(
        'FlippedX',
        _('Horizontally flipped'),
        _('Check if the object is horizontally flipped'),
        _('_PARAM0_ is horizontally flipped'),
        _('Effects'),
        'res/actions/flipX24.png',
        'res/actions/flipX.png'
      )
      .addParameter('object', _('3D cube'), 'Cube3DObject', false)
      .setHidden()
      .setFunctionName('isFlippedX');

    // Deprecated
    object
      .addScopedCondition(
        'FlippedY',
        _('Vertically flipped'),
        _('Check if the object is vertically flipped'),
        _('_PARAM0_ is vertically flipped'),
        _('Effects'),
        'res/actions/flipY24.png',
        'res/actions/flipY.png'
      )
      .addParameter('object', _('3D cube'), 'Cube3DObject', false)
      .setHidden()
      .setFunctionName('isFlippedY');

    // Deprecated
    object
      .addScopedCondition(
        'FlippedZ',
        _('Flipped on Z'),
        _('Check if the object is flipped on Z axis'),
        _('_PARAM0_ is flipped on Z axis'),
        _('Effects'),
        'res/conditions/3d_box.svg',
        'res/conditions/3d_box.svg'
      )
      .addParameter('object', _('3D cube'), 'Cube3DObject', false)
      .setHidden()
      .setFunctionName('isFlippedZ');

    // Deprecated
    object
      .addExpressionAndConditionAndAction(
        'number',
        'RotationX',
        _('Rotation on X axis'),
        _('the rotation on X axis'),
        _('the rotation on X axis'),
        _('Angle'),
        'res/conditions/3d_box.svg'
      )
      .addParameter('object', _('3D cube'), 'Cube3DObject', false)
      .useStandardParameters(
        'number',
        gd.ParameterOptions.makeNewOptions().setDescription(
          _('Angle (in degrees)')
        )
      )
      .setFunctionName('setRotationX')
      .setHidden()
      .setGetter('getRotationX');

    // Deprecated
    object
      .addExpressionAndConditionAndAction(
        'number',
        'RotationY',
        _('Rotation on Y axis'),
        _('the rotation on Y axis'),
        _('the rotation on Y axis'),
        _('Angle'),
        'res/conditions/3d_box.svg'
      )
      .addParameter('object', _('3D cube'), 'Cube3DObject', false)
      .useStandardParameters(
        'number',
        gd.ParameterOptions.makeNewOptions().setDescription(
          _('Angle (in degrees)')
        )
      )
      .setFunctionName('setRotationY')
      .setHidden()
      .setGetter('getRotationY');

    object
      .addExpressionAndConditionAndAction(
        'boolean',
        'FaceVisibility',
        _('Face visibility'),
        _('a face should be visible'),
        _('having its _PARAM1_ face visible'),
        _('Face'),
        'res/conditions/3d_box.svg'
      )
      .addParameter('object', _('3D cube'), 'Cube3DObject', false)
      .addParameter(
        'stringWithSelector',
        _('Face'),
        JSON.stringify(['front', 'back', 'left', 'right', 'top', 'bottom']),
        false
      )
      .useStandardParameters(
        'boolean',
        gd.ParameterOptions.makeNewOptions().setDescription(_('Visible?'))
      )
      .setFunctionName('setFaceVisibility')
      .setGetter('isFaceVisible');

    // Deprecated
    object
      .addScopedAction(
        'TurnAroundX',
        _('Turn around X axis'),
        _(
          "Turn the object around X axis. This axis doesn't move with the object rotation."
        ),
        _('Turn _PARAM0_ from _PARAM1_° around X axis'),
        _('Angle'),
        'res/conditions/3d_box.svg',
        'res/conditions/3d_box.svg'
      )
      .addParameter('object', _('3D cube'), 'Cube3DObject', false)
      .addParameter('number', _('Rotation angle'), '', false)
      .markAsAdvanced()
      .setHidden()
      .setFunctionName('turnAroundX');

    // Deprecated
    object
      .addScopedAction(
        'TurnAroundY',
        _('Turn around Y axis'),
        _(
          "Turn the object around Y axis. This axis doesn't move with the object rotation."
        ),
        _('Turn _PARAM0_ from _PARAM1_° around Y axis'),
        _('Angle'),
        'res/conditions/3d_box.svg',
        'res/conditions/3d_box.svg'
      )
      .addParameter('object', _('3D cube'), 'Cube3DObject', false)
      .addParameter('number', _('Rotation angle'), '', false)
      .markAsAdvanced()
      .setHidden()
      .setFunctionName('turnAroundY');

    // Deprecated
    object
      .addScopedAction(
        'TurnAroundZ',
        _('Turn around Z axis'),
        _(
          "Turn the object around Z axis. This axis doesn't move with the object rotation."
        ),
        _('Turn _PARAM0_ from _PARAM1_° around Z axis'),
        _('Angle'),
        'res/conditions/3d_box.svg',
        'res/conditions/3d_box.svg'
      )
      .addParameter('object', _('3D cube'), 'Cube3DObject', false)
      .addParameter('number', _('Rotation angle'), '', false)
      .markAsAdvanced()
      .setHidden()
      .setFunctionName('turnAroundZ');

    object
      .addScopedAction(
        'SetFaceResource',
        _('Face image'),
        _('Change the image of the face.'),
        _('Change the image of _PARAM1_ face of _PARAM0_ to _PARAM2_'),
        _('Face'),
        'res/conditions/3d_box.svg',
        'res/conditions/3d_box.svg'
      )
      .addParameter('object', _('3D cube'), 'Cube3DObject', false)
      .addParameter(
        'stringWithSelector',
        _('Face'),
        JSON.stringify(['front', 'back', 'left', 'right', 'top', 'bottom']),
        false
      )
      .addParameter('imageResource', _('Image'), '', false)
      .setFunctionName('setFaceResourceName');

    object
      .addScopedAction(
        'SetAllowInstancing',
        _('Allow automatic instancing'),
        _('Enable or disable automatic instancing for this 3D cube.'),
        _('Set automatic instancing for _PARAM0_: _PARAM1_'),
        _('Performance'),
        'res/conditions/3d_box.svg',
        'res/conditions/3d_box.svg'
      )
      .addParameter('object', _('3D cube'), 'Cube3DObject', false)
      .addParameter('yesorno', _('Allow instancing'), '', false)
      .setFunctionName('setAllowInstancing');

    object
      .addScopedAction(
        'SetTint',
        _('Tint color'),
        _('Change the tint of the cube.'),
        _('Change the tint of _PARAM0_ to _PARAM1_'),
        _('Effects'),
        'res/actions/color24.png',
        'res/actions/color.png'
      )
      .addParameter('object', _('3D Cube'), 'Cube3DObject', false)
      .addParameter('color', _('Tint'), '', false)
      .getCodeExtraInformation()
      .setFunctionName('setColor');

    extension
      .addExpression(
        'RenderingDrawCalls',
        _('3D draw calls (last render)'),
        _(
          'Return the number of draw calls of the last 3D render call (debug statistic).'
        ),
        _('3D rendering'),
        'res/conditions/3d_box.svg'
      )
      .addCodeOnlyParameter('currentScene', '')
      .setFunctionName('gdjs.scene3d.renderingStats.getDrawCalls')
      .setIncludeFile('Extensions/3D/Scene3DTools.js');

    extension
      .addExpression(
        'RenderingTriangles',
        _('3D triangles (last render)'),
        _(
          'Return the number of triangles drawn by the last 3D render call (debug statistic).'
        ),
        _('3D rendering'),
        'res/conditions/3d_box.svg'
      )
      .addCodeOnlyParameter('currentScene', '')
      .setFunctionName('gdjs.scene3d.renderingStats.getTriangles')
      .setIncludeFile('Extensions/3D/Scene3DTools.js');

    extension
      .addExpression(
        'InstanceBatchCount',
        _('3D instance batches'),
        _('Return the number of active 3D instance batches (debug statistic).'),
        _('3D rendering'),
        'res/conditions/3d_box.svg'
      )
      .addCodeOnlyParameter('currentScene', '')
      .setFunctionName('gdjs.scene3d.renderingStats.getInstanceBatchCount')
      .setIncludeFile('Extensions/3D/Scene3DTools.js');

    extension
      .addExpression(
        'InstanceCount',
        _('3D instances in batches'),
        _('Return the number of 3D object instances in active batches.'),
        _('3D rendering'),
        'res/conditions/3d_box.svg'
      )
      .addCodeOnlyParameter('currentScene', '')
      .setFunctionName('gdjs.scene3d.renderingStats.getInstanceCount')
      .setIncludeFile('Extensions/3D/Scene3DTools.js');

    extension
      .addExpressionAndConditionAndAction(
        'number',
        'CameraZ',
        _('Camera Z position'),
        _('the camera position on Z axis'),
        _('the camera position on Z axis (layer: _PARAM3_)'),
        '',
        'res/conditions/3d_box.svg'
      )
      .addCodeOnlyParameter('currentScene', '')
      .useStandardParameters('number', gd.ParameterOptions.makeNewOptions())
      .addParameter('layer', _('Layer'), '', true)
      .setDefaultValue('""')
      .addParameter('expression', _('Camera number (default : 0)'), '', true)
      .setDefaultValue('0')
      .markAsAdvanced()
      .setFunctionName('gdjs.scene3d.camera.setCameraZ')
      .setGetter('gdjs.scene3d.camera.getCameraZ')
      .setIncludeFile('Extensions/3D/Scene3DTools.js');

    extension
      .addExpressionAndConditionAndAction(
        'number',
        'CameraRotationX',
        _('Camera X rotation'),
        _('the camera rotation on X axis'),
        _('the camera rotation on X axis (layer: _PARAM3_)'),
        '',
        'res/conditions/3d_box.svg'
      )
      .addCodeOnlyParameter('currentScene', '')
      .useStandardParameters(
        'number',
        gd.ParameterOptions.makeNewOptions().setDescription(
          _('Angle (in degrees)')
        )
      )
      .addParameter('layer', _('Layer'), '', true)
      .setDefaultValue('""')
      .addParameter('expression', _('Camera number (default : 0)'), '', true)
      .setDefaultValue('0')
      .markAsAdvanced()
      .setFunctionName('gdjs.scene3d.camera.setCameraRotationX')
      .setGetter('gdjs.scene3d.camera.getCameraRotationX')
      .setIncludeFile('Extensions/3D/Scene3DTools.js');

    extension
      .addExpressionAndConditionAndAction(
        'number',
        'CameraRotationY',
        _('Camera Y rotation'),
        _('the camera rotation on Y axis'),
        _('the camera rotation on Y axis (layer: _PARAM3_)'),
        '',
        'res/conditions/3d_box.svg'
      )
      .addCodeOnlyParameter('currentScene', '')
      .useStandardParameters(
        'number',
        gd.ParameterOptions.makeNewOptions().setDescription(
          _('Angle (in degrees)')
        )
      )
      .addParameter('layer', _('Layer'), '', true)
      .setDefaultValue('""')
      .addParameter('expression', _('Camera number (default : 0)'), '', true)
      .setDefaultValue('0')
      .markAsAdvanced()
      .setFunctionName('gdjs.scene3d.camera.setCameraRotationY')
      .setGetter('gdjs.scene3d.camera.getCameraRotationY')
      .setIncludeFile('Extensions/3D/Scene3DTools.js');

    extension
      .addExpression(
        'CameraForwardX',
        _('Camera forward vector X component'),
        _('Return the camera forward vector X component.'),
        _('Camera basis'),
        'res/conditions/3d_box.svg'
      )
      .addCodeOnlyParameter('currentScene', '')
      .addParameter('layer', _('Layer'), '', true)
      .setDefaultValue('""')
      .addParameter('expression', _('Camera number (default : 0)'), '', true)
      .setDefaultValue('0')
      .setFunctionName('gdjs.scene3d.camera.getCameraForwardX')
      .setIncludeFile('Extensions/3D/Scene3DTools.js');

    extension
      .addExpression(
        'CameraForwardY',
        _('Camera forward vector Y component'),
        _('Return the camera forward vector Y component.'),
        _('Camera basis'),
        'res/conditions/3d_box.svg'
      )
      .addCodeOnlyParameter('currentScene', '')
      .addParameter('layer', _('Layer'), '', true)
      .setDefaultValue('""')
      .addParameter('expression', _('Camera number (default : 0)'), '', true)
      .setDefaultValue('0')
      .setFunctionName('gdjs.scene3d.camera.getCameraForwardY')
      .setIncludeFile('Extensions/3D/Scene3DTools.js');

    extension
      .addExpression(
        'CameraForwardZ',
        _('Camera forward vector Z component'),
        _('Return the camera forward vector Z component.'),
        _('Camera basis'),
        'res/conditions/3d_box.svg'
      )
      .addCodeOnlyParameter('currentScene', '')
      .addParameter('layer', _('Layer'), '', true)
      .setDefaultValue('""')
      .addParameter('expression', _('Camera number (default : 0)'), '', true)
      .setDefaultValue('0')
      .setFunctionName('gdjs.scene3d.camera.getCameraForwardZ')
      .setIncludeFile('Extensions/3D/Scene3DTools.js');

    extension
      .addExpression(
        'CameraUpX',
        _('Camera up vector X component'),
        _('Return the camera up vector X component.'),
        _('Camera basis'),
        'res/conditions/3d_box.svg'
      )
      .addCodeOnlyParameter('currentScene', '')
      .addParameter('layer', _('Layer'), '', true)
      .setDefaultValue('""')
      .addParameter('expression', _('Camera number (default : 0)'), '', true)
      .setDefaultValue('0')
      .setFunctionName('gdjs.scene3d.camera.getCameraUpX')
      .setIncludeFile('Extensions/3D/Scene3DTools.js');

    extension
      .addExpression(
        'CameraUpY',
        _('Camera up vector Y component'),
        _('Return the camera up vector Y component.'),
        _('Camera basis'),
        'res/conditions/3d_box.svg'
      )
      .addCodeOnlyParameter('currentScene', '')
      .addParameter('layer', _('Layer'), '', true)
      .setDefaultValue('""')
      .addParameter('expression', _('Camera number (default : 0)'), '', true)
      .setDefaultValue('0')
      .setFunctionName('gdjs.scene3d.camera.getCameraUpY')
      .setIncludeFile('Extensions/3D/Scene3DTools.js');

    extension
      .addExpression(
        'CameraUpZ',
        _('Camera up vector Z component'),
        _('Return the camera up vector Z component.'),
        _('Camera basis'),
        'res/conditions/3d_box.svg'
      )
      .addCodeOnlyParameter('currentScene', '')
      .addParameter('layer', _('Layer'), '', true)
      .setDefaultValue('""')
      .addParameter('expression', _('Camera number (default : 0)'), '', true)
      .setDefaultValue('0')
      .setFunctionName('gdjs.scene3d.camera.getCameraUpZ')
      .setIncludeFile('Extensions/3D/Scene3DTools.js');

    extension
      .addExpression(
        'CameraRightX',
        _('Camera right vector X component'),
        _('Return the camera right vector X component.'),
        _('Camera basis'),
        'res/conditions/3d_box.svg'
      )
      .addCodeOnlyParameter('currentScene', '')
      .addParameter('layer', _('Layer'), '', true)
      .setDefaultValue('""')
      .addParameter('expression', _('Camera number (default : 0)'), '', true)
      .setDefaultValue('0')
      .setFunctionName('gdjs.scene3d.camera.getCameraRightX')
      .setIncludeFile('Extensions/3D/Scene3DTools.js');

    extension
      .addExpression(
        'CameraRightY',
        _('Camera right vector Y component'),
        _('Return the camera right vector Y component.'),
        _('Camera basis'),
        'res/conditions/3d_box.svg'
      )
      .addCodeOnlyParameter('currentScene', '')
      .addParameter('layer', _('Layer'), '', true)
      .setDefaultValue('""')
      .addParameter('expression', _('Camera number (default : 0)'), '', true)
      .setDefaultValue('0')
      .setFunctionName('gdjs.scene3d.camera.getCameraRightY')
      .setIncludeFile('Extensions/3D/Scene3DTools.js');

    extension
      .addExpression(
        'CameraRightZ',
        _('Camera right vector Z component'),
        _('Return the camera right vector Z component.'),
        _('Camera basis'),
        'res/conditions/3d_box.svg'
      )
      .addCodeOnlyParameter('currentScene', '')
      .addParameter('layer', _('Layer'), '', true)
      .setDefaultValue('""')
      .addParameter('expression', _('Camera number (default : 0)'), '', true)
      .setDefaultValue('0')
      .setFunctionName('gdjs.scene3d.camera.getCameraRightZ')
      .setIncludeFile('Extensions/3D/Scene3DTools.js');

    extension
      .addAction(
        'TurnCameraTowardObject',
        _('Look at an object'),
        _(
          'Change the camera rotation to look at an object. The camera top always face the screen.'
        ),
        _('Change the camera rotation of _PARAM2_ to look at _PARAM1_'),
        _('Layers and cameras'),
        'res/conditions/3d_box.svg',
        'res/conditions/3d_box.svg'
      )
      .addCodeOnlyParameter('currentScene', '')
      .addParameter('objectPtr', _('Object'), '')
      .addParameter('layer', _('Layer'), '', true)
      .setDefaultValue('""')
      .addParameter('expression', _('Camera number (default : 0)'), '', true)
      .setDefaultValue('0')
      .addParameter('yesorno', _('Stand on Y instead of Z'), '', true)
      .setDefaultValue('false')
      .setFunctionName('gdjs.scene3d.camera.turnCameraTowardObject')
      .setIncludeFile('Extensions/3D/Scene3DTools.js');

    extension
      .addAction(
        'TurnCameraTowardPosition',
        _('Look at a position'),
        _(
          'Change the camera rotation to look at a position. The camera top always face the screen.'
        ),
        _(
          'Change the camera rotation of _PARAM4_ to look at _PARAM1_; _PARAM2_; _PARAM3_'
        ),
        '',
        'res/conditions/3d_box.svg',
        'res/conditions/3d_box.svg'
      )
      .addCodeOnlyParameter('currentScene', '')
      .addParameter('number', _('X position'))
      .addParameter('number', _('Y position'))
      .addParameter('number', _('Z position'))
      .addParameter('layer', _('Layer'), '', true)
      .setDefaultValue('""')
      .addParameter('expression', _('Camera number (default : 0)'), '', true)
      .setDefaultValue('0')
      .addParameter('yesorno', _('Stand on Y instead of Z'), '', true)
      .setDefaultValue('false')
      .setFunctionName('gdjs.scene3d.camera.turnCameraTowardPosition')
      .setIncludeFile('Extensions/3D/Scene3DTools.js');

    extension
      .addExpressionAndConditionAndAction(
        'number',
        'CameraNearPlane',
        _('Camera near plane'),
        _('the camera near plane distance'),
        _('the camera near plane distance'),
        '',
        'res/conditions/3d_box.svg'
      )
      .addCodeOnlyParameter('currentScene', '')
      .useStandardParameters(
        'number',
        gd.ParameterOptions.makeNewOptions().setDescription(_('Distance (> 0)'))
      )
      .addParameter('layer', _('Layer'), '', true)
      .setDefaultValue('""')
      .addParameter('expression', _('Camera number (default : 0)'), '', true)
      .setDefaultValue('0')
      .markAsAdvanced()
      .setFunctionName('gdjs.scene3d.camera.setNearPlane')
      .setGetter('gdjs.scene3d.camera.getNearPlane')
      .setIncludeFile('Extensions/3D/Scene3DTools.js');

    extension
      .addExpressionAndConditionAndAction(
        'number',
        'CameraFarPlane',
        _('Camera far plane'),
        _('the camera far plane distance'),
        _('the camera far plane distance'),
        '',
        'res/conditions/3d_box.svg'
      )
      .addCodeOnlyParameter('currentScene', '')
      .useStandardParameters(
        'number',
        gd.ParameterOptions.makeNewOptions().setDescription(_('Distance (> 0)'))
      )
      .addParameter('layer', _('Layer'), '', true)
      .setDefaultValue('""')
      .addParameter('expression', _('Camera number (default : 0)'), '', true)
      .setDefaultValue('0')
      .markAsAdvanced()
      .setFunctionName('gdjs.scene3d.camera.setFarPlane')
      .setGetter('gdjs.scene3d.camera.getFarPlane')
      .setIncludeFile('Extensions/3D/Scene3DTools.js');

    extension
      .addExpressionAndConditionAndAction(
        'number',
        'CameraFov',
        _('Camera field of view (fov)'),
        _('the camera field of view'),
        _('the camera field of view'),
        '',
        'res/conditions/3d_box.svg'
      )
      .addCodeOnlyParameter('currentScene', '')
      .useStandardParameters(
        'number',
        gd.ParameterOptions.makeNewOptions().setDescription(
          _('Field of view in degrees (between 0° and 180°)')
        )
      )
      .addParameter('layer', _('Layer'), '', true)
      .setDefaultValue('""')
      .addParameter('expression', _('Camera number (default : 0)'), '', true)
      .setDefaultValue('0')
      .markAsAdvanced()
      .setFunctionName('gdjs.scene3d.camera.setFov')
      .setGetter('gdjs.scene3d.camera.getFov')
      .setIncludeFile('Extensions/3D/Scene3DTools.js');

    {
      const effect = extension
        .addEffect('LinearFog')
        .setFullName(_('Fog (linear)'))
        .setDescription(_('Linear fog for 3D objects.'))
        .markAsNotWorkingForObjects()
        .markAsOnlyWorkingFor3D()
        .addIncludeFile('Extensions/3D/LinearFog.js');
      const properties = effect.getProperties();
      properties
        .getOrCreate('color')
        .setValue('255;255;255')
        .setLabel(_('Fog color'))
        .setType('color');
      properties
        .getOrCreate('near')
        .setValue('200')
        .setLabel(_('Distance where the fog starts'))
        .setType('number');
      properties
        .getOrCreate('far')
        .setValue('2000')
        .setLabel(_('Distance where the fog is fully opaque'))
        .setType('number');
    }
    {
      const effect = extension
        .addEffect('ExponentialFog')
        .setFullName(_('Fog (exponential)'))
        .setDescription(_('Exponential fog for 3D objects.'))
        .markAsNotWorkingForObjects()
        .markAsOnlyWorkingFor3D()
        .addIncludeFile('Extensions/3D/ExponentialFog.js');
      const properties = effect.getProperties();
      properties
        .getOrCreate('color')
        .setValue('255;255;255')
        .setLabel(_('Fog color'))
        .setType('color');
      properties
        .getOrCreate('density')
        .setValue('0.0012')
        .setLabel(_('Density'))
        .setDescription(
          _(
            'Density of the fog. Usual values are between 0.0005 (far away) and 0.005 (very thick fog).'
          )
        )
        .setType('number');
    }
    {
      const effect = extension
        .addEffect('AmbientLight')
        .setFullName(_('Ambient light'))
        .setDescription(
          _(
            'A light that illuminates all objects from every direction. Often used along with a Directional light (though a Hemisphere light can be used instead of an Ambient light).'
          )
        )
        .markAsNotWorkingForObjects()
        .markAsOnlyWorkingFor3D()
        .setHelpPath('/objects/3d-light')
        .addIncludeFile('Extensions/3D/AmbientLight.js');
      const properties = effect.getProperties();
      properties
        .getOrCreate('color')
        .setValue('255;255;255')
        .setLabel(_('Light color'))
        .setType('color');
      properties
        .getOrCreate('intensity')
        .setValue('0.75')
        .setLabel(_('Intensity'))
        .setType('number');
    }
    {
      const effect = extension
        .addEffect('DirectionalLight')
        .setFullName(_('Directional light'))
        .setDescription(
          _(
            "A very far light source like the sun. This is the light to use for casting shadows for 3D objects (other lights won't emit shadows). Often used along with a Hemisphere light."
          )
        )
        .markAsNotWorkingForObjects()
        .markAsOnlyWorkingFor3D()
        .setHelpPath('/objects/3d-light')
        .addIncludeFile('Extensions/3D/DirectionalLight.js');
      const properties = effect.getProperties();
      properties
        .getOrCreate('color')
        .setValue('255;255;255')
        .setLabel(_('Light color'))
        .setType('color');
      properties
        .getOrCreate('intensity')
        .setValue('0.5')
        .setLabel(_('Intensity'))
        .setType('number');
      properties
        .getOrCreate('top')
        .setValue('Z+')
        .setLabel(_('3D world top'))
        .setType('choice')
        .addExtraInfo('Z+')
        .addExtraInfo('Y-')
        .setGroup(_('Orientation'));
      properties
        .getOrCreate('elevation')
        .setValue('45')
        .setLabel(_('Elevation'))
        .setType('number')
        .setMeasurementUnit(gd.MeasurementUnit.getDegreeAngle())
        .setGroup(_('Orientation'))
        .setDescription(_('Maximal elevation is reached at 90°.'));
      properties
        .getOrCreate('rotation')
        .setValue('0')
        .setLabel(_('Rotation'))
        .setType('number')
        .setMeasurementUnit(gd.MeasurementUnit.getDegreeAngle())
        .setGroup(_('Orientation'));
      properties
        .getOrCreate('isCastingShadow')
        .setValue('false')
        .setLabel(_('Shadow casting'))
        .setType('boolean')
        .setGroup(_('Shadows'));
      properties
        .getOrCreate('shadowQuality')
        .setValue('medium')
        .addChoice('low', _('Low quality'))
        .addChoice('medium', _('Medium quality'))
        .addChoice('high', _('High quality'))
        .setLabel(_('Shadow quality'))
        .setType('choice')
        .setGroup(_('Shadows'));
      properties
        .getOrCreate('shadowRenderingMode')
        .setValue('centeredAroundCamera')
        .addChoice('fittedToCameraView', _('Fitted to camera view (default)'))
        .addChoice(
          'centeredAroundCamera',
          _("Centered around camera (legacy - don't use anymore)")
        )
        .setLabel(_('Rendering mode'))
        .setDescription(
          _(
            'Fitted to camera view draws shadows only for what the camera sees, up to the shadow distance, for sharper shadows. The legacy mode will be removed in the future.'
          )
        )
        .setType('choice')
        .setGroup(_('Shadows'));
      properties
        .getOrCreate('shadowDistance')
        .setValue('2000')
        .setLabel(_('Shadow distance'))
        .setDescription(
          _(
            'Distance from the camera up to which shadows are drawn. The smaller it is, the sharper shadows are. Not used by the legacy rendering mode.'
          )
        )
        .setType('number')
        .setMeasurementUnit(gd.MeasurementUnit.getPixel())
        .setGroup(_('Shadows'));
      properties
        .getOrCreate('shadowIntensity')
        .setValue('1')
        .setLabel(_('Shadow intensity'))
        .setDescription(
          _(
            'How dark the shadows are, from 0 (no shadow) to 1 (only lit by the other lights).'
          )
        )
        .setType('number')
        .setGroup(_('Shadows'));
      properties
        .getOrCreate('shadowSoftness')
        .setValue('1')
        .setLabel(_('Shadow softness'))
        .setDescription(
          _(
            'How blurry the edges of shadows are, in texels of the shadow map. It has no impact on performance.'
          )
        )
        .setType('number')
        .setGroup(_('Shadows'))
        .setAdvanced(true);
      properties
        .getOrCreate('minimumShadowBias')
        .setValue('0')
        .setLabel(_('Shadow bias'))
        .setDescription(
          _(
            'Use this to avoid "shadow acne" due to depth buffer precision. Choose a value small enough like 0.001 to avoid creating distance between shadows and objects but not too small to avoid shadow glitches on low/medium quality. This value is used for high quality, and multiplied by 1.25 for medium quality and 2 for low quality.'
          )
        )
        .setType('number')
        .setGroup(_('Shadows'))
        .setAdvanced(true);
      properties
        .getOrCreate('shadowNormalBias')
        .setValue('0')
        .setLabel(_('Shadow normal bias'))
        .setDescription(
          _(
            'Use this to avoid "shadow acne" (stripes on lit faces) without detaching shadows from objects. Surfaces are checked against the shadow map slightly above them, along their normal. In texels of the shadow map: 1 is enough in most cases.'
          )
        )
        .setType('number')
        .setGroup(_('Shadows'));
      properties
        .getOrCreate('frustumSize')
        .setValue('4000')
        .setLabel(_('Shadow frustum size'))
        .setDescription(
          _(
            'Size of the area around the camera where shadows are drawn. Only used by the legacy rendering mode.'
          )
        )
        .setType('number')
        .setMeasurementUnit(gd.MeasurementUnit.getPixel())
        .setGroup(_('Shadows'))
        .setDeprecated(true);
      properties
        .getOrCreate('distanceFromCamera')
        .setValue('1500')
        .setLabel(_("Distance from layer's camera"))
        .setDescription(
          _(
            'How far towards the sun objects can be and still cast shadows into the view. Objects farther than this do not cast shadows.'
          )
        )
        .setType('number')
        .setMeasurementUnit(gd.MeasurementUnit.getPixel())
        .setGroup(_('Shadows'))
        .setAdvanced(true);
    }
    {
      const effect = extension
        .addEffect('HemisphereLight')
        .setFullName(_('Hemisphere light'))
        .setDescription(
          _(
            'A light that illuminates objects from every direction with a gradient. Often used along with a Directional light.'
          )
        )
        .markAsNotWorkingForObjects()
        .markAsOnlyWorkingFor3D()
        .setHelpPath('/objects/3d-light')
        .addIncludeFile('Extensions/3D/HemisphereLight.js');
      const properties = effect.getProperties();
      properties
        .getOrCreate('skyColor')
        .setValue('255;255;255')
        .setLabel(_('Sky color'))
        .setType('color');
      properties
        .getOrCreate('groundColor')
        .setValue('127;127;127')
        .setLabel(_('Ground color'))
        .setType('color');
      properties
        .getOrCreate('intensity')
        .setValue('0.5')
        .setLabel(_('Intensity'))
        .setType('number');
      properties
        .getOrCreate('top')
        .setValue('Z+')
        .setLabel(_('3D world top'))
        .setType('choice')
        .addExtraInfo('Z+')
        .addExtraInfo('Y-')
        .setGroup(_('Orientation'));
      properties
        .getOrCreate('elevation')
        .setValue('90')
        .setLabel(_('Elevation'))
        .setType('number')
        .setMeasurementUnit(gd.MeasurementUnit.getDegreeAngle())
        .setGroup(_('Orientation'))
        .setDescription(_('Maximal elevation is reached at 90°.'));
      properties
        .getOrCreate('rotation')
        .setValue('0')
        .setLabel(_('Rotation'))
        .setType('number')
        .setMeasurementUnit(gd.MeasurementUnit.getDegreeAngle())
        .setGroup(_('Orientation'));
    }
    {
      const effect = extension
        .addEffect('Skybox')
        .setFullName(_('Skybox'))
        .setDescription(
          _('Display a background on a cube surrounding the scene.')
        )
        .markAsNotWorkingForObjects()
        .markAsOnlyWorkingFor3D()
        .addIncludeFile('Extensions/3D/Skybox.js');
      const properties = effect.getProperties();
      properties
        .getOrCreate('rightFaceResourceName')
        .setType('resource')
        .addExtraInfo('image')
        .setLabel(_('Right face (X+)'));
      properties
        .getOrCreate('leftFaceResourceName')
        .setType('resource')
        .addExtraInfo('image')
        .setLabel(_('Left face (X-)'));
      properties
        .getOrCreate('topFaceResourceName')
        .setType('resource')
        .addExtraInfo('image')
        .setLabel(_('Top face (Y+)'));
      properties
        .getOrCreate('bottomFaceResourceName')
        .setType('resource')
        .addExtraInfo('image')
        .setLabel(_('Bottom face (Y-)'));
      properties
        .getOrCreate('frontFaceResourceName')
        .setType('resource')
        .addExtraInfo('image')
        .setLabel(_('Front face (Z+)'));
      properties
        .getOrCreate('backFaceResourceName')
        .setType('resource')
        .addExtraInfo('image')
        .setLabel(_('Back face (Z-)'));
      properties
        .getOrCreate('top')
        .setValue('Z+')
        .setLabel(_('3D world top'))
        .setType('choice')
        .addChoice('Z+', _('Z+ (most 3D games)'))
        .addChoice('Y-', _('Y- (side view 3D games)'))
        .addChoice(
          'Legacy',
          _('Legacy Z+ (deprecated, faces must be rotated by hand)')
        )
        .setGroup(_('Orientation'))
        .setDescription(
          _(
            'With Z+ or Y-, the faces are the ones of a usual cube map, as exported by most tools.'
          )
        );
      properties
        .getOrCreate('environmentIntensity')
        .setValue('1')
        .setLabel(_('Environment light intensity'))
        .setType('number')
        .setDescription(
          _(
            'Intensity of the light given by the skybox to 3D boxes and 3D models using a standard material. 0 disables it.'
          )
        );
      properties
        .getOrCreate('backgroundIntensity')
        .setValue('1')
        .setLabel(_('Background brightness'))
        .setType('number')
        .setDescription(
          _(
            'Brightness of the skybox images shown in the background (1 shows them as they are).'
          )
        );
    }
    {
      const effect = extension
        .addEffect('HueAndSaturation')
        .setFullName(_('Hue and saturation'))
        .setDescription(
          _('Adjust hue and saturation. Put it after the tone mapping, if any.')
        )
        .markAsNotWorkingForObjects()
        .markAsOnlyWorkingFor3D()
        .addIncludeFile('Extensions/3D/HueAndSaturationEffect.js');
      const properties = effect.getProperties();
      properties
        .getOrCreate('hue')
        .setValue('0')
        .setLabel(_('Hue'))
        .setType('number')
        .setMeasurementUnit(gd.MeasurementUnit.getDegreeAngle())
        .setDescription(_('Between -180° and 180°'));
      properties
        .getOrCreate('saturation')
        .setValue('0')
        .setLabel(_('Saturation'))
        .setType('number')
        .setDescription(_('Between -1 and 1'));
    }
    {
      const effect = extension
        .addEffect('Exposure')
        .setFullName(_('Exposure'))
        .setDescription(
          _('Adjust exposure. Put it before the tone mapping, if any.')
        )
        .markAsNotWorkingForObjects()
        .markAsOnlyWorkingFor3D()
        .addIncludeFile('Extensions/3D/ExposureEffect.js');
      const properties = effect.getProperties();
      properties
        .getOrCreate('exposure')
        .setValue('1')
        .setLabel(_('Exposure'))
        .setType('number')
        .setDescription(_('Positive value'));
    }
    {
      const effect = extension
        .addEffect('ToneMapping')
        .setFullName(_('Tone mapping'))
        .setDescription(
          _(
            'Map the colors of the scene to the screen like a camera, to keep details in the brightest parts. Put it after the effects on the light of the scene (exposure, depth of field, bloom) and before the color adjustments (brightness and contrast, hue and saturation).'
          )
        )
        .markAsNotWorkingForObjects()
        .markAsOnlyWorkingFor3D()
        .addIncludeFile('Extensions/3D/ToneMappingEffect.js');
      const properties = effect.getProperties();
      properties
        .getOrCreate('mode')
        .setValue('Neutral')
        .setLabel(_('Mode'))
        .setType('choice')
        .addChoice('Neutral', _('Neutral (keeps the colors of the scene)'))
        .addChoice('ACESFilmic', _('ACES Filmic (cinematic, contrasted)'))
        .addChoice('AgX', _('AgX (realistic, soft)'))
        .addChoice('Reinhard', _('Reinhard'))
        .addChoice('Cineon', _('Cineon'));
      properties
        .getOrCreate('exposure')
        .setValue('1')
        .setLabel(_('Exposure'))
        .setType('number')
        .setDescription(_('Brightness of the scene before the tone mapping.'));
    }
    {
      const effect = extension
        .addEffect('Bloom')
        .setFullName(_('Bloom'))
        .setDescription(
          _(
            'Make the brightest parts of the scene glow. Put it before the tone mapping, if any.'
          )
        )
        .markAsNotWorkingForObjects()
        .markAsOnlyWorkingFor3D()
        .addIncludeFile('Extensions/3D/BloomEffect.js');
      const properties = effect.getProperties();
      properties
        .getOrCreate('strength')
        .setValue('0.5')
        .setLabel(_('Strength'))
        .setType('number')
        .setDescription(_('Between 0 and 3'));
      properties
        .getOrCreate('radius')
        .setValue('0.4')
        .setLabel(_('Radius'))
        .setType('number')
        .setDescription(_('Between 0 and 1'));
      properties
        .getOrCreate('threshold')
        .setValue('0.85')
        .setLabel(_('Threshold'))
        .setType('number')
        .setDescription(
          _(
            'Brightness from which pixels glow, between 0 and 1. With 0, the whole scene glows.'
          )
        );
    }
    {
      const effect = extension
        .addEffect('BrightnessAndContrast')
        .setFullName(_('Brightness and contrast.'))
        .setDescription(
          _(
            'Adjust brightness and contrast. Put it after the tone mapping, if any.'
          )
        )
        .markAsNotWorkingForObjects()
        .markAsOnlyWorkingFor3D()
        .addIncludeFile('Extensions/3D/BrightnessAndContrastEffect.js');
      const properties = effect.getProperties();
      properties
        .getOrCreate('brightness')
        .setValue('0')
        .setLabel(_('Brightness'))
        .setType('number')
        .setDescription(_('Between -1 and 1'));
      properties
        .getOrCreate('contrast')
        .setValue('0')
        .setLabel(_('Contrast'))
        .setType('number')
        .setDescription(_('Between -1 and 1'));
    }
    {
      const effect = extension
        .addEffect('N8AO')
        .setFullName(_('Ambient occlusion'))
        .setDescription(
          _(
            'Darken the creases, holes and corners where the ambient light is blocked by nearby surfaces.'
          )
        )
        .markAsNotWorkingForObjects()
        .markAsOnlyWorkingFor3D()
        .addIncludeFile('Extensions/3D/N8AOEffect.js');
      const properties = effect.getProperties();
      properties
        .getOrCreate('radius')
        .setValue('100')
        .setLabel(_('Radius'))
        .setType('number')
        .setMeasurementUnit(gd.MeasurementUnit.getPixel())
        .setDescription(
          _(
            'Distance up to which surfaces darken each other. A radius close to the size of the objects gives the best results.'
          )
        );
      properties
        .getOrCreate('intensity')
        .setValue('3')
        .setLabel(_('Intensity'))
        .setType('number');
      properties
        .getOrCreate('distanceFalloff')
        .setValue('1')
        .setLabel(_('Distance falloff'))
        .setType('number')
        .setDescription(
          _(
            'How fast the ambient occlusion fades away with distance in proportion to its radius.'
          )
        )
        .setAdvanced(true);
      properties
        .getOrCreate('color')
        .setValue('0;0;0')
        .setLabel(_('Color'))
        .setType('color')
        .setAdvanced(true);
      properties
        .getOrCreate('quality')
        .setValue('Performance')
        .setLabel(_('Quality'))
        .setType('choice')
        .addChoice('Performance', _('Fastest (recommended for mobile)'))
        .addChoice('Low', _('Low'))
        .addChoice('Medium', _('Medium'))
        .addChoice('High', _('High'))
        .addChoice('Ultra', _('Ultra (slowest)'))
        .setDescription(
          _(
            'Higher qualities use more samples, giving less noisy shadows but being slower to render.'
          )
        );
    }
    {
      const effect = extension
        .addEffect('DepthOfField')
        .setFullName(_('Depth of field'))
        .setDescription(
          _(
            'Blur what is closer or further than the focus distance, like a camera lens. Put it before the bloom and the tone mapping, if any.'
          )
        )
        .markAsNotWorkingForObjects()
        .markAsOnlyWorkingFor3D()
        .addIncludeFile('Extensions/3D/DepthOfFieldEffect.js');
      const properties = effect.getProperties();
      properties
        .getOrCreate('focusDistance')
        .setValue('500')
        .setLabel(_('Focus distance'))
        .setType('number')
        .setMeasurementUnit(gd.MeasurementUnit.getPixel())
        .setDescription(
          _('Distance from the camera where the image is the sharpest.')
        );
      properties
        .getOrCreate('focusRange')
        .setValue('600')
        .setLabel(_('Focus range'))
        .setType('number')
        .setMeasurementUnit(gd.MeasurementUnit.getPixel())
        .setDescription(
          _('Depth around the focus distance staying fully sharp.')
        );
      properties
        .getOrCreate('transitionDistance')
        .setValue('1500')
        .setLabel(_('Transition distance'))
        .setType('number')
        .setMeasurementUnit(gd.MeasurementUnit.getPixel())
        .setDescription(
          _(
            'Distance after the focus range over which the blur increases up to its maximum.'
          )
        );
      properties
        .getOrCreate('maxBlur')
        .setValue('6')
        .setLabel(_('Maximum blur'))
        .setType('number')
        .setMeasurementUnit(gd.MeasurementUnit.getPixel())
        .setDescription(
          _(
            'Blur radius of the most out-of-focus parts, in pixels of the game resolution.'
          )
        );
    }
    // Don't forget to update the alert condition in Model3DEditor.js when
    // adding a new light.

    return extension;
  },
  /**
   * You can optionally add sanity tests that will check the basic working
   * of your extension behaviors/objects by instantiating behaviors/objects
   * and setting the property to a given value.
   *
   * If you don't have any tests, you can simply return an empty array.
   *
   * But it is recommended to create tests for the behaviors/objects properties you created
   * to avoid mistakes.
   */
  runExtensionSanityTests: function (gd, extension) {
    return [];
  },
  /**
   * Register editors for objects.
   *
   * ℹ️ Run `node import-GDJS-Runtime.js` (in newIDE/app/scripts) if you make any change.
   */
  registerEditorConfigurations: function (objectsEditorService) {},
  /**
   * Register renderers for instance of objects on the scene editor.
   *
   * ℹ️ Run `node import-GDJS-Runtime.js` (in newIDE/app/scripts) if you make any change.
   */
  registerInstanceRenderers: function (objectsRenderingService) {
    const RenderedInstance = objectsRenderingService.RenderedInstance;
    const Rendered3DInstance = objectsRenderingService.Rendered3DInstance;
    const PIXI = objectsRenderingService.PIXI;
    const THREE = objectsRenderingService.THREE;
    const THREE_ADDONS = objectsRenderingService.THREE_ADDONS;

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
     * @param {*} objectConfiguration
     * @returns {string | null}
     */
    const getFirstVisibleFaceResourceName = (objectConfiguration) => {
      const object = gd.castObject(
        objectConfiguration,
        gd.ObjectJsImplementation
      );

      const orderedFaces = [
        ['frontFaceVisible', 'frontFaceResourceName'],
        ['backFaceVisible', 'backFaceResourceName'],
        ['leftFaceVisible', 'leftFaceResourceName'],
        ['rightFaceVisible', 'rightFaceResourceName'],
        ['topFaceVisible', 'topFaceResourceName'],
        ['bottomFaceVisible', 'bottomFaceResourceName'],
      ];

      for (const [
        faceVisibleProperty,
        faceResourceNameProperty,
      ] of orderedFaces) {
        if (object.content[faceVisibleProperty]) {
          const textureResource = object.content[faceResourceNameProperty];
          if (textureResource) return textureResource;
        }
      }

      return null;
    };

    /** @type {THREE.MeshBasicMaterial | null} */
    let transparentMaterial = null;
    /**
     * @returns {THREE.MeshBasicMaterial}
     */
    const getTransparentMaterial = () => {
      if (transparentMaterial) {
        return transparentMaterial;
      }
      const newTransparentMaterial = new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        // Set the alpha test to to ensure the faces behind are rendered
        // (no "back face culling" that would still be done if alphaTest is not set).
        alphaTest: 1,
      });
      transparentMaterial = newTransparentMaterial;
      return newTransparentMaterial;
    };

    class RenderedCube3DObject2DInstance extends RenderedInstance {
      /** @type {number} */
      _defaultWidth;
      /** @type {number} */
      _defaultHeight;
      /** @type {number} */
      _defaultDepth;
      /** @type {number} */
      _centerX = 0;
      /** @type {number} */
      _centerY = 0;
      /**
       * The name of the resource that is rendered.
       * If no face is visible, this will be null.
       * @type {string | null | undefined}
       */
      _renderedResourceName = undefined;
      _renderFallbackObject = false;

      constructor(
        project,
        instance,
        associatedObjectConfiguration,
        pixiContainer,
        pixiResourcesLoader
      ) {
        super(
          project,
          instance,
          associatedObjectConfiguration,
          pixiContainer,
          pixiResourcesLoader
        );
        const object = gd.castObject(
          this._associatedObjectConfiguration,
          gd.ObjectJsImplementation
        );
        this._defaultWidth = object.content.width;
        this._defaultHeight = object.content.height;
        this._defaultDepth = object.content.depth;

        this._pixiObject = new PIXI.Container();
        this._pixiFallbackObject = new PIXI.Graphics();
        this._pixiTexturedObject = new PIXI.Sprite(
          this._pixiResourcesLoader.getInvalidPIXITexture()
        );
        this._pixiObject.addChild(this._pixiTexturedObject);
        this._pixiObject.addChild(this._pixiFallbackObject);
        this._pixiContainer.addChild(this._pixiObject);
        this.updateTexture();
      }

      onRemovedFromScene() {
        super.onRemovedFromScene();
        // Keep textures because they are shared by all sprites.
        this._pixiObject.destroy({ children: true });
      }

      static _getResourceNameToDisplay(objectConfiguration) {
        return getFirstVisibleFaceResourceName(objectConfiguration);
      }

      static getThumbnail(project, resourcesLoader, objectConfiguration) {
        const textureResourceName =
          RenderedCube3DObject2DInstance._getResourceNameToDisplay(
            objectConfiguration
          );
        if (textureResourceName) {
          return resourcesLoader.getResourceFullUrl(
            project,
            textureResourceName,
            {}
          );
        }
        return 'JsPlatform/Extensions/3d_box.svg';
      }

      updateTextureIfNeeded() {
        const textureName =
          RenderedCube3DObject2DInstance._getResourceNameToDisplay(
            this._associatedObjectConfiguration
          );
        if (textureName === this._renderedResourceName) return;

        this.updateTexture();
      }

      updateTexture() {
        const textureName =
          RenderedCube3DObject2DInstance._getResourceNameToDisplay(
            this._associatedObjectConfiguration
          );

        if (!textureName) {
          this._renderFallbackObject = true;
          this._renderedResourceName = null;
        } else {
          const texture = this._pixiResourcesLoader.getPIXITexture(
            this._project,
            textureName
          );
          this._pixiTexturedObject.texture = texture;
          this._centerX = texture.frame.width / 2;
          this._centerY = texture.frame.height / 2;
          this._renderedResourceName = textureName;

          if (!texture.baseTexture.valid) {
            // Post pone texture update if texture is not loaded.
            texture.once('update', () => {
              if (this._wasDestroyed) return;

              this.updateTexture();
              this.updatePIXISprite();
            });
            return;
          }
        }
      }

      updatePIXISprite() {
        const width = this.getWidth();
        const height = this.getHeight();
        const objectTextureFrame = this._pixiTexturedObject.texture.frame;
        // In case the texture is not loaded yet, we don't want to crash.
        if (!objectTextureFrame) return;

        this._pixiTexturedObject.anchor.x =
          this._centerX / objectTextureFrame.width;
        this._pixiTexturedObject.anchor.y =
          this._centerY / objectTextureFrame.height;

        this._pixiTexturedObject.angle = this._instance.getAngle();
        const scaleX =
          (width / objectTextureFrame.width) *
          (this._instance.isFlippedX() ? -1 : 1);
        const scaleY =
          (height / objectTextureFrame.height) *
          (this._instance.isFlippedY() ? -1 : 1);
        this._pixiTexturedObject.scale.x = scaleX;
        this._pixiTexturedObject.scale.y = scaleY;

        this._pixiTexturedObject.position.x =
          this._instance.getX() +
          this._centerX * Math.abs(this._pixiTexturedObject.scale.x);
        this._pixiTexturedObject.position.y =
          this._instance.getY() +
          this._centerY * Math.abs(this._pixiTexturedObject.scale.y);
      }

      updateFallbackObject() {
        const width = this.getWidth();
        const height = this.getHeight();

        this._pixiFallbackObject.clear();
        this._pixiFallbackObject.beginFill(0x0033ff);
        this._pixiFallbackObject.lineStyle(1, 0xffd900, 1);
        this._pixiFallbackObject.moveTo(-width / 2, -height / 2);
        this._pixiFallbackObject.lineTo(width / 2, -height / 2);
        this._pixiFallbackObject.lineTo(width / 2, height / 2);
        this._pixiFallbackObject.lineTo(-width / 2, height / 2);
        this._pixiFallbackObject.endFill();

        this._pixiFallbackObject.position.x = this._instance.getX() + width / 2;
        this._pixiFallbackObject.position.y =
          this._instance.getY() + height / 2;
        this._pixiFallbackObject.angle = this._instance.getAngle();

        if (this._instance.isFlippedX()) this._pixiFallbackObject.scale.x = -1;
        if (this._instance.isFlippedY()) this._pixiFallbackObject.scale.y = -1;
      }

      update() {
        this.updateTextureIfNeeded();

        this._pixiFallbackObject.visible = this._renderFallbackObject;
        this._pixiTexturedObject.visible = !this._renderFallbackObject;

        if (this._renderFallbackObject) {
          this.updateFallbackObject();
        } else {
          this.updatePIXISprite();
        }
      }

      getDefaultWidth() {
        return this._defaultWidth;
      }

      getDefaultHeight() {
        return this._defaultHeight;
      }

      getDefaultDepth() {
        return this._defaultDepth;
      }

      getCenterX() {
        if (this._renderFallbackObject) {
          return this.getWidth() / 2;
        } else {
          return this._centerX * this._pixiTexturedObject.scale.x;
        }
      }

      getCenterY() {
        if (this._renderFallbackObject) {
          return this.getHeight() / 2;
        } else {
          return this._centerY * this._pixiTexturedObject.scale.y;
        }
      }
    }

    class RenderedCube3DObject3DInstance extends Rendered3DInstance {
      _defaultWidth = 1;
      _defaultHeight = 1;
      _defaultDepth = 1;
      _faceResourceNames = new Array(6).fill(null);
      _faceVisibilities = new Array(6).fill(null);
      _shouldRepeatTextureOnFace = new Array(6).fill(null);
      _tileScale = 1;
      _facesOrientation = 'Y';
      _backFaceUpThroughWhichAxisRotation = 'X';
      _shouldUseTransparentTexture = false;
      _materialType = '';
      _tint = '';
      _panelSpriteEnabledFaces = new Array(6).fill(false);
      _panelSpriteFaceSettings = new Array(6).fill(null);
      _panelSpriteTextures = new Array(6).fill(null);
      _materialsUpdateId = 0;

      constructor(
        project,
        instance,
        associatedObjectConfiguration,
        pixiContainer,
        threeGroup,
        pixiResourcesLoader
      ) {
        super(
          project,
          instance,
          associatedObjectConfiguration,
          pixiContainer,
          threeGroup,
          pixiResourcesLoader
        );
        this._pixiObject = new PIXI.Graphics();
        this._pixiContainer.addChild(this._pixiObject);

        const geometry = new THREE.BoxGeometry(1, 1, 1);
        const materials = [
          getTransparentMaterial(),
          getTransparentMaterial(),
          getTransparentMaterial(),
          getTransparentMaterial(),
          getTransparentMaterial(),
          getTransparentMaterial(),
        ];
        this._threeObject = new THREE.Mesh(geometry, materials);
        this._threeObject.rotation.order = 'ZYX';
        this._threeGroup.add(this._threeObject);

        this.updateThreeObject();
      }

      /** Width/height of a face, in pixels, used as the 9-slice canvas size. */
      _getFaceSize(faceIndex) {
        const x = Math.abs(this._threeObject.scale.x);
        const y = Math.abs(this._threeObject.scale.y);
        const z = Math.abs(this._threeObject.scale.z);
        // front/back: width x height, left/right: depth x height,
        // top/bottom: width x depth.
        if (faceIndex === 2 || faceIndex === 3) return [z, y];
        if (faceIndex === 4 || faceIndex === 5) return [x, z];
        return [x, y];
      }

      _disposePanelSpriteTextures() {
        for (let index = 0; index < 6; index++) {
          if (this._panelSpriteTextures[index]) {
            this._panelSpriteTextures[index].dispose();
            this._panelSpriteTextures[index] = null;
          }
        }
      }

      onRemovedFromScene() {
        super.onRemovedFromScene();
        this._disposePanelSpriteTextures();
      }

      async _updateThreeObjectMaterials() {
        const updateId = ++this._materialsUpdateId;
        const createdTextures = [];
        const getFaceMaterial = async (project, faceIndex) => {
          if (!this._faceVisibilities[faceIndex]) {
            return getTransparentMaterial();
          }

          const material = await this._pixiResourcesLoader.getThreeMaterial(
            project,
            this._faceResourceNames[faceIndex],
            {
              forceBasicMaterial: this._materialType === 'Basic',
              useTransparentTexture: this._shouldUseTransparentTexture,
            }
          );

          if (!this._panelSpriteEnabledFaces[faceIndex]) return material;

          // Build a 9-sliced version of the face texture on an offscreen canvas.
          const textureMaterial = /** @type {THREE.MeshBasicMaterial} */ (
            material
          );
          const image = /** @type {HTMLImageElement | null} */ (
            textureMaterial.map && textureMaterial.map.image
          );
          if (!image) return material;
          const resource = project
            .getResourcesManager()
            .getResource(this._faceResourceNames[faceIndex]);
          const smooth = !resource || gd.asImageResource(resource).isSmooth();
          const [width, height] = this._getFaceSize(faceIndex);
          const canvas = drawPanelSpriteFaceToCanvas(
            image,
            width,
            height,
            this._panelSpriteFaceSettings[faceIndex],
            smooth,
            this._panelSpriteFaceSettings[faceIndex].repeat
          );
          if (!canvas) return material;

          const texture = new THREE.CanvasTexture(canvas);
          texture.colorSpace = THREE.SRGBColorSpace;
          texture.wrapS = THREE.RepeatWrapping;
          texture.wrapT = THREE.RepeatWrapping;
          texture.magFilter = smooth ? THREE.LinearFilter : THREE.NearestFilter;
          texture.minFilter = smooth ? THREE.LinearFilter : THREE.NearestFilter;
          texture.needsUpdate = true;
          createdTextures.push({ faceIndex, texture });

          const panelMaterial = /** @type {THREE.MeshBasicMaterial} */ (
            material.clone()
          );
          panelMaterial.map = texture;
          return panelMaterial;
        };

        try {
          const materials = await Promise.all([
            getFaceMaterial(this._project, materialIndexToFaceIndex[0]),
            getFaceMaterial(this._project, materialIndexToFaceIndex[1]),
            getFaceMaterial(this._project, materialIndexToFaceIndex[2]),
            getFaceMaterial(this._project, materialIndexToFaceIndex[3]),
            getFaceMaterial(this._project, materialIndexToFaceIndex[4]),
            getFaceMaterial(this._project, materialIndexToFaceIndex[5]),
          ]);
          if (this._wasDestroyed || updateId !== this._materialsUpdateId) {
            for (const { texture } of createdTextures) texture.dispose();
            return;
          }

          // Release the textures generated by the previous update.
          for (let index = 0; index < 6; index++) {
            if (this._panelSpriteTextures[index]) {
              this._panelSpriteTextures[index].dispose();
            }
            this._panelSpriteTextures[index] = null;
          }
          for (const { faceIndex, texture } of createdTextures) {
            this._panelSpriteTextures[faceIndex] = texture;
          }

          this._threeObject.material[0] = materials[0];
          this._threeObject.material[1] = materials[1];
          this._threeObject.material[2] = materials[2];
          this._threeObject.material[3] = materials[3];
          this._threeObject.material[4] = materials[4];
          this._threeObject.material[5] = materials[5];

          this._updateTextureUvMapping();
        } catch (error) {
          // A resource may not be loaded yet: discard the textures created
          // during this failed attempt to avoid leaking them.
          for (const { texture } of createdTextures) texture.dispose();
          throw error;
        }
      }

      _updateTint() {
        const tints = [];
        const normalizedTint = objectsRenderingService
          .hexNumberToRGBArray(
            objectsRenderingService.rgbOrHexToHexNumber(this._tint)
          )
          .map((component) => component / 255);

        for (
          let i = 0;
          i < this._threeObject.geometry.attributes.position.count;
          i++
        ) {
          tints.push(...normalizedTint);
        }

        this._threeObject.geometry.setAttribute(
          'color',
          new THREE.BufferAttribute(new Float32Array(tints), 3)
        );
      }

      static _getResourceNameToDisplay(objectConfiguration) {
        return getFirstVisibleFaceResourceName(objectConfiguration);
      }

      updateThreeObject() {
        /** @type {gdjs.Cube3DObjectData} */
        //@ts-ignore This works because the properties are set to `content` in JavaScript.
        const object = gd.castObject(
          this._associatedObjectConfiguration,
          gd.ObjectJsImplementation
        );

        this._defaultWidth = object.content.width;
        this._defaultHeight = object.content.height;
        this._defaultDepth = object.content.depth;

        const width = this.getWidth();
        const height = this.getHeight();
        const depth = this.getDepth();

        this._threeObject.position.set(
          this._instance.getX() + width / 2,
          this._instance.getY() + height / 2,
          this._instance.getZ() + depth / 2
        );

        this._threeObject.rotation.set(
          RenderedInstance.toRad(this._instance.getRotationX()),
          RenderedInstance.toRad(this._instance.getRotationY()),
          RenderedInstance.toRad(this._instance.getAngle())
        );

        let materialsDirty = false;
        let uvMappingDirty = false;
        let tintDirty = false;

        const shouldUseTransparentTexture =
          object.content.enableTextureTransparency || false;
        if (this._shouldUseTransparentTexture !== shouldUseTransparentTexture) {
          this._shouldUseTransparentTexture = shouldUseTransparentTexture;
          materialsDirty = true;
        }
        const materialType = object.content.materialType;
        if (this._materialType !== materialType) {
          this._materialType = materialType;
          materialsDirty = true;
        }
        const tint = object.content.tint || '255;255;255';
        if (this._tint !== tint) {
          this._tint = tint;
          tintDirty = true;
        }

        const faceResourceNames = [
          object.content.frontFaceResourceName,
          object.content.backFaceResourceName,
          object.content.leftFaceResourceName,
          object.content.rightFaceResourceName,
          object.content.topFaceResourceName,
          object.content.bottomFaceResourceName,
        ];
        if (
          this._faceResourceNames[0] !== faceResourceNames[0] ||
          this._faceResourceNames[1] !== faceResourceNames[1] ||
          this._faceResourceNames[2] !== faceResourceNames[2] ||
          this._faceResourceNames[3] !== faceResourceNames[3] ||
          this._faceResourceNames[4] !== faceResourceNames[4] ||
          this._faceResourceNames[5] !== faceResourceNames[5]
        ) {
          this._faceResourceNames = faceResourceNames;
          materialsDirty = true;
        }

        const faceVisibilities = [
          object.content.frontFaceVisible,
          object.content.backFaceVisible,
          object.content.leftFaceVisible,
          object.content.rightFaceVisible,
          object.content.topFaceVisible,
          object.content.bottomFaceVisible,
        ];
        if (
          this._faceVisibilities[0] !== faceVisibilities[0] ||
          this._faceVisibilities[1] !== faceVisibilities[1] ||
          this._faceVisibilities[2] !== faceVisibilities[2] ||
          this._faceVisibilities[3] !== faceVisibilities[3] ||
          this._faceVisibilities[4] !== faceVisibilities[4] ||
          this._faceVisibilities[5] !== faceVisibilities[5]
        ) {
          this._faceVisibilities = faceVisibilities;
          materialsDirty = true;
          uvMappingDirty = true;
        }

        const shouldRepeatTextureOnFace = [
          object.content.frontFaceResourceRepeat || false,
          object.content.backFaceResourceRepeat || false,
          object.content.leftFaceResourceRepeat || false,
          object.content.rightFaceResourceRepeat || false,
          object.content.topFaceResourceRepeat || false,
          object.content.bottomFaceResourceRepeat || false,
        ];
        if (
          this._shouldRepeatTextureOnFace[0] !== shouldRepeatTextureOnFace[0] ||
          this._shouldRepeatTextureOnFace[1] !== shouldRepeatTextureOnFace[1] ||
          this._shouldRepeatTextureOnFace[2] !== shouldRepeatTextureOnFace[2] ||
          this._shouldRepeatTextureOnFace[3] !== shouldRepeatTextureOnFace[3] ||
          this._shouldRepeatTextureOnFace[4] !== shouldRepeatTextureOnFace[4] ||
          this._shouldRepeatTextureOnFace[5] !== shouldRepeatTextureOnFace[5]
        ) {
          this._shouldRepeatTextureOnFace = shouldRepeatTextureOnFace;
          uvMappingDirty = true;
        }

        // Per-face panel sprite (9-slice) settings.
        const panelSpriteEnabledFaces = [];
        const panelSpriteFaceSettings = [];
        for (const faceName of cube3DFaceNames) {
          const prefix = faceName + 'FacePanelSprite';
          panelSpriteEnabledFaces.push(!!object.content[prefix + 'Enabled']);
          const readNumber = (suffix, fallback) => {
            const value = object.content[prefix + suffix];
            return typeof value === 'number' ? value : fallback;
          };
          panelSpriteFaceSettings.push({
            topMargin: readNumber('TopMargin', 0),
            bottomMargin: readNumber('BottomMargin', 0),
            leftMargin: readNumber('LeftMargin', 0),
            rightMargin: readNumber('RightMargin', 0),
            defaultWidth: readNumber('DefaultWidth', 32),
            defaultHeight: readNumber('DefaultHeight', 32),
            repeat: !!object.content[prefix + 'Repeat'],
          });
        }
        if (
          panelSpriteEnabledFaces.some(
            (enabled, index) => enabled !== this._panelSpriteEnabledFaces[index]
          ) ||
          panelSpriteFaceSettings.some((settings, index) => {
            const previous = this._panelSpriteFaceSettings[index];
            if (!previous) return true;
            return Object.keys(settings).some(
              (key) => settings[key] !== previous[key]
            );
          })
        ) {
          this._panelSpriteEnabledFaces = panelSpriteEnabledFaces;
          this._panelSpriteFaceSettings = panelSpriteFaceSettings;
          materialsDirty = true;
          uvMappingDirty = true;
        }

        const tileScale = object.content.tileScale || 1;
        if (tileScale !== this._tileScale) {
          this._tileScale = tileScale;
          uvMappingDirty = true;
        }

        const backFaceUpThroughWhichAxisRotation =
          object.content.backFaceUpThroughWhichAxisRotation || 'X';
        if (
          backFaceUpThroughWhichAxisRotation !==
          this._backFaceUpThroughWhichAxisRotation
        ) {
          this._backFaceUpThroughWhichAxisRotation =
            backFaceUpThroughWhichAxisRotation;
          uvMappingDirty = true;
        }

        const facesOrientation = object.content.facesOrientation || 'Y';
        if (facesOrientation !== this._facesOrientation) {
          this._facesOrientation = facesOrientation;
          uvMappingDirty = true;
        }

        const scaleX = width * (this._instance.isFlippedX() ? -1 : 1);
        const scaleY = height * (this._instance.isFlippedY() ? -1 : 1);
        const scaleZ = depth * (this._instance.isFlippedZ() ? -1 : 1);
        if (
          scaleX !== this._threeObject.scale.x ||
          scaleY !== this._threeObject.scale.y ||
          scaleZ !== this._threeObject.scale.z
        ) {
          this._threeObject.scale.set(scaleX, scaleY, scaleZ);
          uvMappingDirty = true;
          // The 9-slice canvas has to be regenerated when the face size changes.
          if (this._panelSpriteEnabledFaces.some(Boolean)) {
            materialsDirty = true;
          }
        }

        if (materialsDirty) this._updateThreeObjectMaterials();
        if (uvMappingDirty) this._updateTextureUvMapping();
        if (tintDirty) this._updateTint();
      }

      /**
       * Updates the UV mapping of the geometry in order to repeat a material
       * over the different faces of the cube.
       * The mesh must be configured with a list of materials in order
       * for the method to work.
       */
      _updateTextureUvMapping() {
        /** @type {THREE.BufferAttribute} */
        // @ts-ignore - position is stored as a Float32BufferAttribute
        const pos = this._threeObject.geometry.getAttribute('position');
        /** @type {THREE.BufferAttribute} */
        // @ts-ignore - uv is stored as a Float32BufferAttribute
        const uvMapping = this._threeObject.geometry.getAttribute('uv');
        const startIndex = 0;
        const endIndex = 23;
        const tileScale = this._tileScale || 1;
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
          const material = this._threeObject.material[materialIndex];
          if (!material || !material.map) {
            continue;
          }

          const faceIndex = materialIndexToFaceIndex[materialIndex];
          // Panel sprite wins when both flags are set (corrupted/old data).
          const shouldRepeatTexture =
            !this._panelSpriteEnabledFaces[faceIndex] &&
            this._shouldRepeatTextureOnFace[faceIndex];

          const shouldOrientateFacesTowardsY = this._facesOrientation === 'Y';

          let x = 0;
          let y = 0;
          switch (materialIndex) {
            case 0:
              // Right face
              if (shouldRepeatTexture) {
                if (shouldOrientateFacesTowardsY) {
                  x =
                    -(
                      this._threeObject.scale.z / material.map.source.data.width
                    ) *
                    (pos.getZ(vertexIndex) - 0.5);
                  y =
                    -(
                      this._threeObject.scale.y /
                      material.map.source.data.height
                    ) *
                    (pos.getY(vertexIndex) + 0.5);
                } else {
                  x =
                    -(
                      this._threeObject.scale.y / material.map.source.data.width
                    ) *
                    (pos.getY(vertexIndex) - 0.5);
                  y =
                    (this._threeObject.scale.z /
                      material.map.source.data.height) *
                    (pos.getZ(vertexIndex) - 0.5);
                }
              } else {
                if (shouldOrientateFacesTowardsY) {
                  [x, y] =
                    noRepeatTextureVertexIndexToUvMapping[vertexIndex % 4];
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
                    (this._threeObject.scale.z /
                      material.map.source.data.width) *
                    (pos.getZ(vertexIndex) + 0.5);
                  y =
                    -(
                      this._threeObject.scale.y /
                      material.map.source.data.height
                    ) *
                    (pos.getY(vertexIndex) + 0.5);
                } else {
                  x =
                    (this._threeObject.scale.y /
                      material.map.source.data.width) *
                    (pos.getY(vertexIndex) + 0.5);
                  y =
                    (this._threeObject.scale.z /
                      material.map.source.data.height) *
                    (pos.getZ(vertexIndex) - 0.5);
                }
              } else {
                if (shouldOrientateFacesTowardsY) {
                  [x, y] =
                    noRepeatTextureVertexIndexToUvMapping[vertexIndex % 4];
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
                  (this._threeObject.scale.x / material.map.source.data.width) *
                  (pos.getX(vertexIndex) + 0.5);
                y =
                  (this._threeObject.scale.z /
                    material.map.source.data.height) *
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
                    (this._threeObject.scale.x /
                      material.map.source.data.width) *
                    (pos.getX(vertexIndex) + 0.5);
                  y =
                    -(
                      this._threeObject.scale.z /
                      material.map.source.data.height
                    ) *
                    (pos.getZ(vertexIndex) + 0.5);
                } else {
                  x =
                    -(
                      this._threeObject.scale.x / material.map.source.data.width
                    ) *
                    (pos.getX(vertexIndex) - 0.5);
                  y =
                    (this._threeObject.scale.z /
                      material.map.source.data.height) *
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
                  (this._threeObject.scale.x / material.map.source.data.width) *
                  (pos.getX(vertexIndex) + 0.5);
                y =
                  -(
                    this._threeObject.scale.y / material.map.source.data.height
                  ) *
                  (pos.getY(vertexIndex) + 0.5);
              } else {
                [x, y] = noRepeatTextureVertexIndexToUvMapping[vertexIndex % 4];
              }
              break;
            case 5:
              // Back face
              const shouldBackFaceBeUpThroughXAxisRotation =
                this._backFaceUpThroughWhichAxisRotation === 'X';

              if (shouldRepeatTexture) {
                x =
                  (shouldBackFaceBeUpThroughXAxisRotation ? 1 : -1) *
                  (this._threeObject.scale.x / material.map.source.data.width) *
                  (pos.getX(vertexIndex) +
                    (shouldBackFaceBeUpThroughXAxisRotation ? 1 : -1) * 0.5);
                y =
                  (shouldBackFaceBeUpThroughXAxisRotation ? 1 : -1) *
                  (this._threeObject.scale.y /
                    material.map.source.data.height) *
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

      updatePixiObject() {
        const width = this.getWidth();
        const height = this.getHeight();

        this._pixiObject.clear();
        this._pixiObject.beginFill(0x999999, 0.2);
        this._pixiObject.lineStyle(1, 0xffd900, 0);
        this._pixiObject.moveTo(-width / 2, -height / 2);
        this._pixiObject.lineTo(width / 2, -height / 2);
        this._pixiObject.lineTo(width / 2, height / 2);
        this._pixiObject.lineTo(-width / 2, height / 2);
        this._pixiObject.endFill();

        this._pixiObject.position.x = this._instance.getX() + width / 2;
        this._pixiObject.position.y = this._instance.getY() + height / 2;
        this._pixiObject.angle = this._instance.getAngle();
      }

      update() {
        this.updatePixiObject();
        this.updateThreeObject();
      }

      getDefaultWidth() {
        return this._defaultWidth;
      }

      getDefaultHeight() {
        return this._defaultHeight;
      }

      getDefaultDepth() {
        return this._defaultDepth;
      }
    }

    objectsRenderingService.registerInstanceRenderer(
      'Scene3D::Cube3DObject',
      RenderedCube3DObject2DInstance
    );
    objectsRenderingService.registerInstance3DRenderer(
      'Scene3D::Cube3DObject',
      RenderedCube3DObject3DInstance
    );

    const epsilon = 1 / (1 << 16);

    class Model3DRendered2DInstance extends RenderedInstance {
      /** @type {number} */
      _defaultWidth;
      /** @type {number} */
      _defaultHeight;
      /** @type {number} */
      _defaultDepth;

      /** @type {[number | null, number | null, number | null]} */
      _originPoint;
      /** @type {[number | null, number | null, number | null]} */
      _centerPoint;

      /** @type {[number, number, number]} */
      _modelOriginPoint = [0, 0, 0];

      constructor(
        project,
        instance,
        associatedObjectConfiguration,
        pixiContainer,
        pixiResourcesLoader
      ) {
        super(
          project,
          instance,
          associatedObjectConfiguration,
          pixiContainer,
          pixiResourcesLoader
        );
        const object = gd.castObject(
          this._associatedObjectConfiguration,
          gd.Model3DObjectConfiguration
        );

        this._defaultWidth = object.getWidth();
        this._defaultHeight = object.getHeight();
        this._defaultDepth = object.getDepth();
        const rotationX = object.getRotationX();
        const rotationY = object.getRotationY();
        const rotationZ = object.getRotationZ();
        const keepAspectRatio = object.shouldKeepAspectRatio();
        const modelResourceName = object.getModelResourceName();

        this._originPoint = getPointForLocation(object.getOriginLocation());
        this._centerPoint = getPointForLocation(object.getCenterLocation());

        // This renderer shows a placeholder for the object:
        this._pixiObject = new PIXI.Graphics();
        this._pixiContainer.addChild(this._pixiObject);

        this._pixiResourcesLoader
          .get3DModel(project, modelResourceName)
          .then((model3d) => {
            if (this._wasDestroyed) return;
            const clonedModel3D = THREE_ADDONS.SkeletonUtils.clone(
              model3d.scene
            );
            // This group hold the rotation defined by properties.
            const threeObject = new THREE.Group();
            threeObject.rotation.order = 'ZYX';
            threeObject.add(clonedModel3D);
            this._updateDefaultTransformation(
              threeObject,
              rotationX,
              rotationY,
              rotationZ,
              this._defaultWidth,
              this._defaultHeight,
              this._defaultDepth,
              keepAspectRatio
            );
          });
      }

      onRemovedFromScene() {
        super.onRemovedFromScene();
        this._pixiObject.destroy({ children: true });
      }

      static getThumbnail(project, resourcesLoader, objectConfiguration) {
        const modelResourceName = gd
          .castObject(objectConfiguration, gd.Model3DObjectConfiguration)
          .getModelResourceName();
        const previewUrl =
          resourcesLoader.getModel3DPreviewUrl &&
          resourcesLoader.getModel3DPreviewUrl(project, modelResourceName);
        return previewUrl || 'JsPlatform/Extensions/3d_model.svg';
      }

      getOriginX() {
        const originPoint = this.getOriginPoint();
        return this.getWidth() * originPoint[0];
      }

      getOriginY() {
        const originPoint = this.getOriginPoint();
        return this.getHeight() * originPoint[1];
      }

      getCenterX() {
        const centerPoint = this.getCenterPoint();
        return this.getWidth() * centerPoint[0];
      }

      getCenterY() {
        const centerPoint = this.getCenterPoint();
        return this.getHeight() * centerPoint[1];
      }

      getOriginPoint() {
        return [
          this._originPoint[0] === null
            ? this._modelOriginPoint[0]
            : this._originPoint[0],
          this._originPoint[1] === null
            ? this._modelOriginPoint[1]
            : this._originPoint[1],
          this._originPoint[2] === null
            ? this._modelOriginPoint[2]
            : this._originPoint[2],
        ];
      }

      getCenterPoint() {
        return [
          this._centerPoint[0] === null
            ? this._modelOriginPoint[0]
            : this._centerPoint[0],
          this._centerPoint[1] === null
            ? this._modelOriginPoint[1]
            : this._centerPoint[1],
          this._centerPoint[2] === null
            ? this._modelOriginPoint[2]
            : this._centerPoint[2],
        ];
      }

      _updateDefaultTransformation(
        threeObject,
        rotationX,
        rotationY,
        rotationZ,
        originalWidth,
        originalHeight,
        originalDepth,
        keepAspectRatio
      ) {
        // These formulas are also used in:
        // - gdjs.Model3DRuntimeObject3DRenderer._updateDefaultTransformation
        // - Model3DEditor.modelSize
        threeObject.rotation.set(
          (rotationX * Math.PI) / 180,
          (rotationY * Math.PI) / 180,
          (rotationZ * Math.PI) / 180
        );
        threeObject.updateMatrixWorld(true);
        const boundingBox = new THREE.Box3().setFromObject(threeObject);
        const shouldKeepModelOrigin =
          this._originPoint[0] === null ||
          this._originPoint[1] === null ||
          this._originPoint[2] === null;
        if (shouldKeepModelOrigin) {
          // Keep the origin as part of the model.
          // For instance, a model can be 1 face of a cube and we want to keep the
          // inside as part of the object even if it's just void.
          // It also avoids to have the origin outside of the object box.
          boundingBox.expandByPoint(
            new THREE.Vector3(
              this._originPoint[0] === null ? 0 : boundingBox.min[0],
              this._originPoint[1] === null ? 0 : boundingBox.min[1],
              this._originPoint[2] === null ? 0 : boundingBox.min[2]
            )
          );
        }

        const modelWidth = boundingBox.max.x - boundingBox.min.x;
        const modelHeight = boundingBox.max.y - boundingBox.min.y;
        const modelDepth = boundingBox.max.z - boundingBox.min.z;
        this._modelOriginPoint[0] =
          modelWidth < epsilon ? 0 : -boundingBox.min.x / modelWidth;
        this._modelOriginPoint[1] =
          modelHeight < epsilon ? 0 : -boundingBox.min.y / modelHeight;
        this._modelOriginPoint[2] =
          modelDepth < epsilon ? 0 : -boundingBox.min.z / modelDepth;

        // The model is flipped on Y axis.
        this._modelOriginPoint[1] = 1 - this._modelOriginPoint[1];

        // Center the model.
        const centerPoint = this._centerPoint;
        if (centerPoint[0]) {
          threeObject.position.x = -(
            boundingBox.min.x +
            modelWidth * centerPoint[0]
          );
        }
        if (centerPoint[1]) {
          // The model is flipped on Y axis.
          threeObject.position.y = -(
            boundingBox.min.y +
            modelHeight * (1 - centerPoint[1])
          );
        }
        if (centerPoint[2]) {
          threeObject.position.z = -(
            boundingBox.min.z +
            modelDepth * centerPoint[2]
          );
        }

        // Rotate the model.
        threeObject.scale.set(1, 1, 1);
        threeObject.rotation.set(
          (rotationX * Math.PI) / 180,
          (rotationY * Math.PI) / 180,
          (rotationZ * Math.PI) / 180
        );

        // Stretch the model in a 1x1x1 cube.
        const scaleX = modelWidth < epsilon ? 1 : 1 / modelWidth;
        const scaleY = modelHeight < epsilon ? 1 : 1 / modelHeight;
        const scaleZ = modelDepth < epsilon ? 1 : 1 / modelDepth;

        const scaleMatrix = new THREE.Matrix4();
        // Flip on Y because the Y axis is on the opposite side of direct basis.
        // It avoids models to be like a mirror refection.
        scaleMatrix.makeScale(scaleX, -scaleY, scaleZ);
        threeObject.updateMatrix();
        threeObject.applyMatrix4(scaleMatrix);

        if (keepAspectRatio) {
          // Reduce the object dimensions to keep aspect ratio.
          const widthRatio =
            modelWidth < epsilon
              ? Number.POSITIVE_INFINITY
              : originalWidth / modelWidth;
          const heightRatio =
            modelHeight < epsilon
              ? Number.POSITIVE_INFINITY
              : originalHeight / modelHeight;
          const depthRatio =
            modelDepth < epsilon
              ? Number.POSITIVE_INFINITY
              : originalDepth / modelDepth;
          let scaleRatio = Math.min(widthRatio, heightRatio, depthRatio);
          if (!Number.isFinite(scaleRatio)) {
            scaleRatio = 1;
          }

          this._defaultWidth = scaleRatio * modelWidth;
          this._defaultHeight = scaleRatio * modelHeight;
          this._defaultDepth = scaleRatio * modelDepth;
        }
      }

      update() {
        const width = this.getWidth();
        const height = this.getHeight();
        const centerPoint = this.getCenterPoint();
        const centerX = width * centerPoint[0];
        const centerY = height * centerPoint[1];

        const minX = 0 - centerX;
        const minY = 0 - centerY;
        const maxX = width - centerX;
        const maxY = height - centerY;
        this._pixiObject.clear();
        this._pixiObject.beginFill(0x0033ff);
        this._pixiObject.lineStyle(1, 0xffd900, 1);
        this._pixiObject.moveTo(minX, minY);
        this._pixiObject.lineTo(maxX, minY);
        this._pixiObject.lineTo(maxX, maxY);
        this._pixiObject.lineTo(minX, maxY);
        this._pixiObject.endFill();

        this._pixiObject.moveTo(minX, minY);
        this._pixiObject.lineTo(maxX, maxY);
        this._pixiObject.moveTo(maxX, minY);
        this._pixiObject.lineTo(minX, maxY);

        const originPoint = this.getOriginPoint();
        this._pixiObject.position.x =
          this._instance.getX() - width * (originPoint[0] - centerPoint[0]);
        this._pixiObject.position.y =
          this._instance.getY() - height * (originPoint[1] - centerPoint[1]);
        this._pixiObject.angle = this._instance.getAngle();
      }

      getDefaultWidth() {
        return this._defaultWidth;
      }

      getDefaultHeight() {
        return this._defaultHeight;
      }

      getDefaultDepth() {
        return this._defaultDepth;
      }
    }

    /**
     * @param {[number | null, number | null, number | null]} point1
     * @param {[number | null, number | null, number | null]} point2
     * @returns {boolean}
     */
    const isSamePoint = (point1, point2) => {
      if (!!point1 !== !!point2) return false;
      // At this point || or && doesn't matter and the type checking prefer ||.
      if (!point1 || !point2) return true;
      return (
        point1[0] === point2[0] &&
        point1[1] === point2[1] &&
        point1[2] === point2[2]
      );
    };

    /**
     * @param {string} location
     * @returns {[number | null, number | null, number | null]}
     */
    const getPointForLocation = (location) => {
      switch (location) {
        case 'ModelOrigin':
          return [null, null, null];
        case 'ObjectCenter':
          return [0.5, 0.5, 0.5];
        case 'CenteredOnZ':
          return [null, null, 0.5];
        case 'BottomCenterZ':
          return [0.5, 0.5, 0];
        case 'BottomCenterY':
          return [0.5, 1, 0.5];
        case 'TopLeft':
          return [0, 0, 0];
        default:
          return [null, null, null];
      }
    };

    class Model3DRendered3DInstance extends Rendered3DInstance {
      _defaultWidth = 1;
      _defaultHeight = 1;
      _defaultDepth = 1;
      _originalWidth = 1;
      _originalHeight = 1;
      _originalDepth = 1;
      _rotationX = 0;
      _rotationY = 0;
      _rotationZ = 0;
      _keepAspectRatio = false;
      /** @type {[number | null, number | null, number | null]} */
      _originPoint = [null, null, null];
      /** @type {[number | null, number | null, number | null]} */
      _centerPoint = [null, null, null];

      /** @type {[number, number, number]} */
      _modelOriginPoint = [0, 0, 0];

      /** @type {THREE.Object3D | null} */
      _clonedModel3D = null;

      constructor(
        project,
        instance,
        associatedObjectConfiguration,
        pixiContainer,
        threeGroup,
        pixiResourcesLoader
      ) {
        super(
          project,
          instance,
          associatedObjectConfiguration,
          pixiContainer,
          threeGroup,
          pixiResourcesLoader
        );

        this._pixiObject = new PIXI.Graphics();
        this._pixiContainer.addChild(this._pixiObject);

        this._threeObject = new THREE.Group();
        this._threeObject.rotation.order = 'ZYX';
        this._threeObject.castShadow = true;
        this._threeObject.receiveShadow = true;
        this._threeGroup.add(this._threeObject);
      }

      getOriginX() {
        const originPoint = this.getOriginPoint();
        return this.getWidth() * originPoint[0];
      }

      getOriginY() {
        const originPoint = this.getOriginPoint();
        return this.getHeight() * originPoint[1];
      }

      getOriginZ() {
        const originPoint = this.getOriginPoint();
        return this.getDepth() * originPoint[2];
      }

      getCenterX() {
        const centerPoint = this.getCenterPoint();
        return this.getWidth() * centerPoint[0];
      }

      getCenterY() {
        const centerPoint = this.getCenterPoint();
        return this.getHeight() * centerPoint[1];
      }

      getCenterZ() {
        const centerPoint = this.getCenterPoint();
        return this.getDepth() * centerPoint[2];
      }

      getOriginPoint() {
        return [
          this._originPoint[0] === null
            ? this._modelOriginPoint[0]
            : this._originPoint[0],
          this._originPoint[1] === null
            ? this._modelOriginPoint[1]
            : this._originPoint[1],
          this._originPoint[2] === null
            ? this._modelOriginPoint[2]
            : this._originPoint[2],
        ];
      }

      getCenterPoint() {
        return [
          this._centerPoint[0] === null
            ? this._modelOriginPoint[0]
            : this._centerPoint[0],
          this._centerPoint[1] === null
            ? this._modelOriginPoint[1]
            : this._centerPoint[1],
          this._centerPoint[2] === null
            ? this._modelOriginPoint[2]
            : this._centerPoint[2],
        ];
      }

      _updateDefaultTransformation() {
        if (!this._clonedModel3D) {
          // Model is not ready - nothing to do.
          return;
        }

        if (this._threeModelGroup) {
          // Remove any previous container as we will recreate it just below
          this._threeObject.clear();
        }

        // This group hold the rotation defined by properties.
        // Always restart from a new group to avoid miscomputing bounding boxes/sizes.
        const threeModelGroup = new THREE.Group();
        this._threeModelGroup = threeModelGroup;
        threeModelGroup.rotation.order = 'ZYX';
        threeModelGroup.add(this._clonedModel3D);

        threeModelGroup.rotation.set(
          (this._rotationX * Math.PI) / 180,
          (this._rotationY * Math.PI) / 180,
          (this._rotationZ * Math.PI) / 180
        );
        threeModelGroup.updateMatrixWorld(true);
        const boundingBox = new THREE.Box3().setFromObject(threeModelGroup);

        const shouldKeepModelOrigin =
          this._originPoint[0] === null ||
          this._originPoint[1] === null ||
          this._originPoint[2] === null;
        if (shouldKeepModelOrigin) {
          // Keep the origin as part of the model.
          // For instance, a model can be 1 face of a cube and we want to keep the
          // inside as part of the object even if it's just void.
          // It also avoids to have the origin outside of the object box.
          boundingBox.expandByPoint(
            new THREE.Vector3(
              this._originPoint[0] === null ? 0 : boundingBox.min[0],
              this._originPoint[1] === null ? 0 : boundingBox.min[1],
              this._originPoint[2] === null ? 0 : boundingBox.min[2]
            )
          );
        }

        const modelWidth = boundingBox.max.x - boundingBox.min.x;
        const modelHeight = boundingBox.max.y - boundingBox.min.y;
        const modelDepth = boundingBox.max.z - boundingBox.min.z;
        this._modelOriginPoint[0] =
          modelWidth < epsilon ? 0 : -boundingBox.min.x / modelWidth;
        this._modelOriginPoint[1] =
          modelHeight < epsilon ? 0 : -boundingBox.min.y / modelHeight;
        this._modelOriginPoint[2] =
          modelDepth < epsilon ? 0 : -boundingBox.min.z / modelDepth;

        // The model is flipped on Y axis.
        this._modelOriginPoint[1] = 1 - this._modelOriginPoint[1];

        // Center the model.
        const centerPoint = this._centerPoint;
        if (centerPoint[0] !== null) {
          threeModelGroup.position.x = -(
            boundingBox.min.x +
            modelWidth * centerPoint[0]
          );
        }
        if (centerPoint[1] !== null) {
          // The model is flipped on Y axis.
          threeModelGroup.position.y = -(
            boundingBox.min.y +
            modelHeight * (1 - centerPoint[1])
          );
        }
        if (centerPoint[2] !== null) {
          threeModelGroup.position.z = -(
            boundingBox.min.z +
            modelDepth * centerPoint[2]
          );
        }

        // Rotate the model.
        threeModelGroup.scale.set(1, 1, 1);
        threeModelGroup.rotation.set(
          (this._rotationX * Math.PI) / 180,
          (this._rotationY * Math.PI) / 180,
          (this._rotationZ * Math.PI) / 180
        );

        // Stretch the model in a 1x1x1 cube.
        const scaleX = modelWidth < epsilon ? 1 : 1 / modelWidth;
        const scaleY = modelHeight < epsilon ? 1 : 1 / modelHeight;
        const scaleZ = modelDepth < epsilon ? 1 : 1 / modelDepth;

        const scaleMatrix = new THREE.Matrix4();
        // Flip on Y because the Y axis is on the opposite side of direct basis.
        // It avoids models to be like a mirror refection.
        scaleMatrix.makeScale(scaleX, -scaleY, scaleZ);
        threeModelGroup.updateMatrix();
        threeModelGroup.applyMatrix4(scaleMatrix);

        if (this._keepAspectRatio) {
          // Reduce the object dimensions to keep aspect ratio.
          const widthRatio =
            modelWidth < epsilon
              ? Number.POSITIVE_INFINITY
              : this._originalWidth / modelWidth;
          const heightRatio =
            modelHeight < epsilon
              ? Number.POSITIVE_INFINITY
              : this._originalHeight / modelHeight;
          const depthRatio =
            modelDepth < epsilon
              ? Number.POSITIVE_INFINITY
              : this._originalDepth / modelDepth;
          const minScaleRatio = Math.min(widthRatio, heightRatio, depthRatio);
          if (!Number.isFinite(minScaleRatio)) {
            this._defaultWidth = this._originalWidth;
            this._defaultHeight = this._originalHeight;
            this._defaultDepth = this._originalDepth;
          } else {
            if (widthRatio === minScaleRatio) {
              this._defaultWidth = this._originalWidth;
              this._defaultHeight = Rendered3DInstance.applyRatio({
                oldReferenceValue: modelWidth,
                newReferenceValue: this._originalWidth,
                valueToApplyTo: modelHeight,
              });
              this._defaultDepth = Rendered3DInstance.applyRatio({
                oldReferenceValue: modelWidth,
                newReferenceValue: this._originalWidth,
                valueToApplyTo: modelDepth,
              });
            } else if (heightRatio === minScaleRatio) {
              this._defaultWidth = Rendered3DInstance.applyRatio({
                oldReferenceValue: modelHeight,
                newReferenceValue: this._originalHeight,
                valueToApplyTo: modelWidth,
              });

              this._defaultHeight = this._originalHeight;
              this._defaultDepth = Rendered3DInstance.applyRatio({
                oldReferenceValue: modelHeight,
                newReferenceValue: this._originalHeight,
                valueToApplyTo: modelDepth,
              });
            } else {
              this._defaultWidth = Rendered3DInstance.applyRatio({
                oldReferenceValue: modelDepth,
                newReferenceValue: this._originalDepth,
                valueToApplyTo: modelWidth,
              });
              this._defaultHeight = Rendered3DInstance.applyRatio({
                oldReferenceValue: modelDepth,
                newReferenceValue: this._originalDepth,
                valueToApplyTo: modelHeight,
              });
              this._defaultDepth = this._originalDepth;
            }
          }
        } else {
          this._defaultWidth = this._originalWidth;
          this._defaultHeight = this._originalHeight;
          this._defaultDepth = this._originalDepth;
        }

        this._threeObject.add(threeModelGroup);
      }

      updateThreeObject() {
        const object = gd.castObject(
          this._associatedObjectConfiguration,
          gd.Model3DObjectConfiguration
        );

        let defaultTransformationDirty = false;

        const originalWidth = object.getWidth();
        const originalHeight = object.getHeight();
        const originalDepth = object.getDepth();
        if (
          this._originalWidth !== originalWidth ||
          this._originalHeight !== originalHeight ||
          this._originalDepth !== originalDepth
        ) {
          this._originalWidth = originalWidth;
          this._originalHeight = originalHeight;
          this._originalDepth = originalDepth;
          defaultTransformationDirty = true;
        }

        const rotationX = object.getRotationX();
        const rotationY = object.getRotationY();
        const rotationZ = object.getRotationZ();
        if (
          this._rotationX !== rotationX ||
          this._rotationY !== rotationY ||
          this._rotationZ !== rotationZ
        ) {
          this._rotationX = rotationX;
          this._rotationY = rotationY;
          this._rotationZ = rotationZ;
          defaultTransformationDirty = true;
        }

        const keepAspectRatio = object.shouldKeepAspectRatio();
        if (this._keepAspectRatio !== keepAspectRatio) {
          this._keepAspectRatio = keepAspectRatio;
          defaultTransformationDirty = true;
        }

        const originPoint = getPointForLocation(object.getOriginLocation());
        if (!isSamePoint(originPoint, this._originPoint)) {
          this._originPoint = originPoint;
          defaultTransformationDirty = true;
        }

        const centerPoint = getPointForLocation(object.getCenterLocation());
        if (!isSamePoint(centerPoint, this._centerPoint)) {
          this._centerPoint = centerPoint;
          defaultTransformationDirty = true;
        }

        if (defaultTransformationDirty) this._updateDefaultTransformation();

        const modelResourceName = object.getModelResourceName();
        if (this._modelResourceName !== modelResourceName) {
          this._modelResourceName = modelResourceName;

          this._pixiResourcesLoader
            .get3DModel(this._project, modelResourceName)
            .then((model3d) => {
              if (this._wasDestroyed) return;
              this._clonedModel3D = THREE_ADDONS.SkeletonUtils.clone(
                model3d.scene
              );

              this._updateDefaultTransformation();
            });
        }

        this._updateThreeObjectPosition();
      }

      _updateThreeObjectPosition() {
        const width = this.getWidth();
        const height = this.getHeight();
        const depth = this.getDepth();

        const originPoint = this.getOriginPoint();
        const centerPoint = this.getCenterPoint();
        this._threeObject.position.set(
          this._instance.getX() - width * (originPoint[0] - centerPoint[0]),
          this._instance.getY() - height * (originPoint[1] - centerPoint[1]),
          this._instance.getZ() - depth * (originPoint[2] - centerPoint[2])
        );

        this._threeObject.rotation.set(
          RenderedInstance.toRad(this._instance.getRotationX()),
          RenderedInstance.toRad(this._instance.getRotationY()),
          RenderedInstance.toRad(this._instance.getAngle())
        );

        const scaleX = width * (this._instance.isFlippedX() ? -1 : 1);
        const scaleY = height * (this._instance.isFlippedY() ? -1 : 1);
        const scaleZ = depth * (this._instance.isFlippedZ() ? -1 : 1);

        if (
          scaleX !== this._threeObject.scale.x ||
          scaleY !== this._threeObject.scale.y ||
          scaleZ !== this._threeObject.scale.z
        ) {
          this._threeObject.scale.set(scaleX, scaleY, scaleZ);
        }
      }

      updatePixiObject() {
        const width = this.getWidth();
        const height = this.getHeight();
        const centerPoint = this.getCenterPoint();
        const centerX = width * centerPoint[0];
        const centerY = height * centerPoint[1];

        const minX = 0 - centerX;
        const minY = 0 - centerY;
        const maxX = width - centerX;
        const maxY = height - centerY;
        this._pixiObject.clear();
        this._pixiObject.beginFill(0x999999, 0.2);
        this._pixiObject.lineStyle(1, 0xffd900, 0);
        this._pixiObject.moveTo(minX, minY);
        this._pixiObject.lineTo(maxX, minY);
        this._pixiObject.lineTo(maxX, maxY);
        this._pixiObject.lineTo(minX, maxY);
        this._pixiObject.endFill();

        const originPoint = this.getOriginPoint();
        this._pixiObject.position.x =
          this._instance.getX() - width * (originPoint[0] - centerPoint[0]);
        this._pixiObject.position.y =
          this._instance.getY() - height * (originPoint[1] - centerPoint[1]);
        this._pixiObject.angle = this._instance.getAngle();
      }

      update() {
        this.updatePixiObject();
        this.updateThreeObject();
      }

      getDefaultWidth() {
        return this._defaultWidth;
      }

      getDefaultHeight() {
        return this._defaultHeight;
      }

      getDefaultDepth() {
        return this._defaultDepth;
      }
    }

    objectsRenderingService.registerInstanceRenderer(
      'Scene3D::Model3DObject',
      Model3DRendered2DInstance
    );

    objectsRenderingService.registerInstance3DRenderer(
      'Scene3D::Model3DObject',
      Model3DRendered3DInstance
    );
  },
};
