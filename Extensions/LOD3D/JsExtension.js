//@ts-check
/// <reference path="../JsExtensionTypes.d.ts" />
/** @type {ExtensionModule} */
module.exports = {
  createExtension: function (_, gd) {
    const extension = new gd.PlatformExtension();
    extension
      .setExtensionInformation(
        'LOD3D',
        _('Auto LOD (Level of Detail)'),
        _(
          'Automatic LOD behavior for 3D models: generates simplified meshes at runtime and switches High/Medium/Low detail by distance to the camera or a reference object. Includes optional sleeping for far objects.'
        ),
        '',
        'MIT'
      )
      .setShortDescription(_('Automatic Level of Detail system for 3D models.'))
      .setDimension('3D')
      .setExtensionHelpPath('/behaviors/lod3d')
      .setCategory('Visual effect')
      .setTags('3d, lod, optimization, culling')
      .setIconUrl('JsPlatform/Extensions/lod3d.svg');
    extension
      .addInstructionOrExpressionGroupMetadata(_('Auto LOD (Level of Detail)'))
      .setIcon('JsPlatform/Extensions/lod3d.svg');

    const behavior = new gd.BehaviorJsImplementation();
    behavior.initializeContent = function (content) {
      const defaults = {
        MediumDistance: 500,
        LowDistance: 1500,
        CullDistance: 0,
        MediumQuality: 50,
        LowQuality: 15,
        CheckInterval: 0.1,
        ReferenceObject: '',
        CameraLayer: '',
        Use2DDistance: false,
        PausePhysics: false,
        PauseBehaviors: false,
        SleepDistance: 0,
        SleepMargin: 10,
        MaxWakesPerFrame: 2,
      };
      Object.keys(defaults).forEach((name) => {
        const value = defaults[name];
        const child = content.addChild(name);
        if (typeof value === 'boolean') child.setBoolValue(value);
        else if (typeof value === 'number') child.setDoubleValue(value);
        else child.setStringValue(value);
      });
    };
    behavior.updateProperty = function (content, name, value) {
      const child = content.getOrCreateChild(name);
      if (['ReferenceObject', 'CameraLayer'].includes(name))
        child.setStringValue(value);
      else if (
        ['Use2DDistance', 'PausePhysics', 'PauseBehaviors'].includes(name)
      )
        child.setBoolValue(value === '1' || value === 'true');
      else if (
        [
          'MediumDistance',
          'LowDistance',
          'CullDistance',
          'MediumQuality',
          'LowQuality',
          'CheckInterval',
          'SleepDistance',
          'SleepMargin',
          'MaxWakesPerFrame',
        ].includes(name)
      ) {
        const n = Number(value);
        if (!Number.isFinite(n)) return false;
        child.setDoubleValue(n);
      } else return false;
      return true;
    };
    behavior.getProperties = function (content) {
      const props = new gd.MapStringPropertyDescriptor();
      /** @type {Array<[string, string, string, string, string | number | boolean, string | null]>} */
      const descriptors = [
        [
          'MediumDistance',
          'Number',
          'Medium LOD starts at (distance)',
          'From this distance the Medium detail mesh is used (0 = never use Medium)',
          500,
          'pixel',
        ],
        [
          'LowDistance',
          'Number',
          'Low LOD starts at (distance)',
          'From this distance the Low detail mesh is used (0 = never use Low)',
          1500,
          'pixel',
        ],
        [
          'CullDistance',
          'Number',
          'Hide beyond (distance)',
          'From this distance the object is hidden completely (0 = never hide)',
          0,
          'pixel',
        ],
        [
          'MediumQuality',
          'Number',
          'Medium LOD quality (%)',
          'Percentage of triangles kept for Medium LOD (1-100)',
          50,
          'percent',
        ],
        [
          'LowQuality',
          'Number',
          'Low LOD quality (%)',
          'Percentage of triangles kept for Low LOD (1-100)',
          15,
          'percent',
        ],
        [
          'CheckInterval',
          'Number',
          'Check interval (seconds)',
          'How often to measure distance. Higher = faster game',
          0.1,
          'second',
        ],
        [
          'ReferenceObject',
          'String',
          'Reference object name',
          'Measure distance to this object (e.g. Player). Empty = use the camera',
          '',
          null,
        ],
        [
          'CameraLayer',
          'String',
          'Camera layer',
          'Layer whose camera is used when no reference object is set (empty = base layer)',
          '',
          null,
        ],
        [
          'Use2DDistance',
          'Boolean',
          'Ignore height (X/Y only)',
          'Measure distance on X/Y only, ignoring Z',
          false,
          null,
        ],
        [
          'PausePhysics',
          'Boolean',
          'Pause physics when far',
          'Stops the Physics3D body (Dynamic only) while the object is far away. Static/Kinematic bodies are never paused. Velocity is restored on wake-up.',
          false,
          null,
        ],
        [
          'PauseBehaviors',
          'Boolean',
          'Pause other behaviors when far',
          'Deactivates all the other behaviors of the object (except Physics3D and this one) while it is far away, and re-activates only those it paused.',
          false,
          null,
        ],
        [
          'SleepDistance',
          'Number',
          'Sleep distance',
          'Distance from which the object goes to sleep (0 = use the Cull distance; if both are 0, nothing sleeps)',
          0,
          'pixel',
        ],
        [
          'SleepMargin',
          'Number',
          'Wake-up margin (%)',
          'Hysteresis: the object wakes up only below Sleep distance minus this percentage, so it does not flicker at the limit (0-90)',
          10,
          'percent',
        ],
        [
          'MaxWakesPerFrame',
          'Number',
          'Max sleep/wake switches per frame',
          'Streaming budget shared by all objects: limits how many objects switch state each frame to avoid hitches (0 = unlimited)',
          2,
          null,
        ],
      ];
      descriptors.forEach(
        ([name, type, label, description, defaultValue, unit]) => {
          const child = content.getChild(name);
          const d = props.getOrCreate(name);
          const value = content.hasChild(name)
            ? type === 'Boolean'
              ? child.getBoolValue()
                ? 'true'
                : 'false'
              : type === 'Number'
                ? child.getDoubleValue().toString(10)
                : child.getStringValue()
            : String(defaultValue);
          d.setValue(value)
            .setType(type)
            .setLabel(_(label))
            .setDescription(_(description));
          if (unit === 'pixel')
            d.setMeasurementUnit(gd.MeasurementUnit.getPixel());
          if (unit === 'second')
            d.setMeasurementUnit(gd.MeasurementUnit.getSecond());
          if (
            name === 'PausePhysics' ||
            name === 'PauseBehaviors' ||
            name === 'SleepDistance' ||
            name === 'SleepMargin' ||
            name === 'MaxWakesPerFrame'
          )
            d.setGroup(_('Sleep (far objects)'));
        }
      );
      return props;
    };
    // @ts-ignore BehaviorJsImplementation is a valid implementation of Behavior.
    const lod = extension
      .addBehavior(
        'LODBehavior',
        _('Auto LOD (Level of Detail)'),
        'LOD3D',
        _(
          'Automatic LOD for a single 3D model, switching detail by distance and optionally sleeping far objects.'
        ),
        '',
        'JsPlatform/Extensions/lod3d.svg',
        'LODBehavior',
        /** @type {any} */ (behavior),
        new gd.BehaviorsSharedData()
      )
      .addIncludeFile('Extensions/LOD3D/lod3druntimebehavior.js')
      .addPropertyGroup(_('Sleep (far objects)'));
    const addObjectBehavior = (instruction) =>
      instruction
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'LOD3D::LODBehavior');
    addObjectBehavior(
      lod.addScopedAction(
        'Refresh',
        _('Force LOD refresh'),
        _('Force the next LOD check to happen on the next frame'),
        _('Force LOD refresh of _PARAM0_'),
        _('LOD'),
        'JsPlatform/Extensions/lod3d.svg',
        'JsPlatform/Extensions/lod3d.svg'
      )
    ).setFunctionName('refresh');
    addObjectBehavior(
      lod.addScopedCondition(
        'IsShown',
        _('LOD object is shown'),
        _('Check if the object is currently visible (not culled by distance)'),
        _('_PARAM0_ is shown by LOD (not culled)'),
        _('LOD'),
        'JsPlatform/Extensions/lod3d.svg',
        'JsPlatform/Extensions/lod3d.svg'
      )
    ).setFunctionName('isShown');
    addObjectBehavior(
      lod.addScopedCondition(
        'IsAsleep',
        _('LOD object is asleep'),
        _(
          'Check if the object is currently asleep (physics and/or behaviors paused because it is far away)'
        ),
        _('_PARAM0_ is asleep (paused by LOD)'),
        _('LOD'),
        'JsPlatform/Extensions/lod3d.svg',
        'JsPlatform/Extensions/lod3d.svg'
      )
    ).setFunctionName('isAsleep');
    const distance = lod.addExpression(
      'Distance',
      _('LOD distance'),
      _('Distance used by LOD (to camera or reference object)'),
      _('LOD'),
      'JsPlatform/Extensions/lod3d.svg'
    );
    addObjectBehavior(distance).setFunctionName('getDistance');
    const level = lod.addExpression(
      'Level',
      _('LOD level'),
      _('Current LOD level: 0 = High, 1 = Medium, 2 = Low, 3 = Hidden'),
      _('LOD'),
      'JsPlatform/Extensions/lod3d.svg'
    );
    addObjectBehavior(level).setFunctionName('getLevel');
    return extension;
  },
  runExtensionSanityTests: () => [],
};
