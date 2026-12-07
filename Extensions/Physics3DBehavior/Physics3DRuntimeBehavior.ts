/// <reference path="./jolt-physics.d.ts" />

namespace Jolt {
  export interface Body {
    gdjsAssociatedBehavior: gdjs.Physics3DRuntimeBehavior | null;
  }
}

const epsilon = 1 / (1 << 16);

namespace gdjs {
  const loadJolt = async () => {
    try {
      const module = await import('./jolt-physics.wasm.js');
      const initializeJoltPhysics = module.default;
      if (!initializeJoltPhysics) {
        throw new Error('No default export found in Jolt.');
      }

      const Jolt = await initializeJoltPhysics();
      //@ts-ignore
      window.Jolt = Jolt;
    } catch (err) {
      console.error('Unable to load Jolt physics library.', err);
      throw err;
    }
  };
  gdjs.registerAsynchronouslyLoadingLibraryPromise(loadJolt());

  export interface RuntimeScene {
    physics3DSharedData: gdjs.Physics3DSharedData | null;
  }
  interface Physics3DNetworkSyncDataType {
    px: number | undefined;
    py: number | undefined;
    pz: number | undefined;
    rx: number | undefined;
    ry: number | undefined;
    rz: number | undefined;
    rw: number | undefined;
    lvx: number | undefined;
    lvy: number | undefined;
    lvz: number | undefined;
    avx: number | undefined;
    avy: number | undefined;
    avz: number | undefined;
    aw: boolean | undefined;
    layers: number;
    masks: number;
    bodyType: string;
  }

  /** @category Behaviors > Physics 3D */
  export interface Physics3DNetworkSyncData extends BehaviorNetworkSyncData {
    props: Physics3DNetworkSyncDataType;
  }

  const isModel3D = (
    object: gdjs.RuntimeObject
  ): object is gdjs.Model3DRuntimeObject => {
    //@ts-ignore We are checking if the methods are present.
    return object._modelResourceName;
  };

  /** @category Behaviors > Physics 3D */
  export class Physics3DSharedData {
    gravityX: float;
    gravityY: float;
    gravityZ: float;
    worldScale: float;
    worldInvScale: float;

    jolt: Jolt.JoltInterface;
    physicsSystem: Jolt.PhysicsSystem;
    bodyInterface: Jolt.BodyInterface;
    /** Contact listener to keep track of current collisions */
    contactListener: Jolt.ContactListenerJS;
    /** Avoid creating new vectors all the time */
    _tempVec3 = new Jolt.Vec3();
    _tempRVec3 = new Jolt.RVec3();
    _tempQuat = new Jolt.Quat();

    stepped: boolean = false;
    /**
     * List of physics behavior in the runtimeScene. It should be updated
     * when a new physics object is created (constructor), on destruction (onDestroy),
     * on behavior activation (onActivate) and on behavior deactivation (onDeActivate).
     */
    _registeredBehaviors: Set<Physics3DRuntimeBehavior>;
    _behaviorsByBodyId = new Map<number, Physics3DRuntimeBehavior>();
    _activeBodyIds: Jolt.BodyIDVector;
    _pendingBodyIds = new Jolt.ArrayBodyID();
    lastStepDurationMs: number = 0;
    private _sharedShapes = new Map<
      string,
      { shape: Jolt.Shape; users: number }
    >();

    private _physics3DHooks: Array<gdjs.Physics3DRuntimeBehavior.Physics3DHook> =
      [];

    constructor(instanceContainer: gdjs.RuntimeInstanceContainer, sharedData) {
      this._registeredBehaviors = new Set<Physics3DRuntimeBehavior>();
      this.gravityX = sharedData.gravityX;
      this.gravityY = sharedData.gravityY;
      this.gravityZ = sharedData.gravityZ;
      this.worldScale = sharedData.worldScale;
      this.worldInvScale = 1 / this.worldScale;

      // Initialize Jolt
      const settings = new Jolt.JoltSettings();
      gdjs.Physics3DSharedData.setupCollisionFiltering(settings);
      this.jolt = new Jolt.JoltInterface(settings);
      Jolt.destroy(settings);
      this.physicsSystem = this.jolt.GetPhysicsSystem();
      this.physicsSystem.SetGravity(
        this.getVec3(this.gravityX, this.gravityY, this.gravityZ)
      );
      this.bodyInterface = this.physicsSystem.GetBodyInterface();
      this._activeBodyIds = new Jolt.BodyIDVector();

      this.contactListener = new Jolt.ContactListenerJS();
      this.physicsSystem.SetContactListener(this.contactListener);
      this.contactListener.OnContactAdded = (
        bodyPtrA: number,
        bodyPtrB: number,
        manifoldPtr: number,
        settingsPtr: number
      ): void => {
        const bodyA = Jolt.wrapPointer(bodyPtrA, Jolt.Body);
        const bodyB = Jolt.wrapPointer(bodyPtrB, Jolt.Body);

        const behaviorA = bodyA.gdjsAssociatedBehavior;
        const behaviorB = bodyB.gdjsAssociatedBehavior;
        if (!behaviorA || !behaviorB) {
          return;
        }

        behaviorA.onContactBegin(behaviorB);
        behaviorB.onContactBegin(behaviorA);
      };
      this.contactListener.OnContactRemoved = (
        subShapePairPtr: number
      ): void => {
        const subShapePair = Jolt.wrapPointer(
          subShapePairPtr,
          Jolt.SubShapeIDPair
        );

        // This is ok because bodies are not deleted during the Physics step.
        const bodyLockInterface = this.physicsSystem.GetBodyLockInterface();
        const bodyA = bodyLockInterface.TryGetBody(subShapePair.GetBody1ID());
        const bodyB = bodyLockInterface.TryGetBody(subShapePair.GetBody2ID());

        const behaviorA = bodyA.gdjsAssociatedBehavior;
        const behaviorB = bodyB.gdjsAssociatedBehavior;
        if (!behaviorA || !behaviorB) {
          return;
        }

        behaviorA.onContactEnd(behaviorB);
        behaviorB.onContactEnd(behaviorA);
      };
      this.contactListener.OnContactPersisted = (
        bodyPtrA: number,
        bodyPtrB: number,
        manifoldPtr: number,
        settingsPtr: number
      ): void => {
        // TODO we could rely on this event.
      };
      this.contactListener.OnContactValidate = (
        bodyPtrA: number,
        bodyPtrB: number,
        inBaseOffset: number,
        inCollisionResult: number
      ): number => {
        return Jolt.ValidateResult_AcceptAllContactsForThisBodyPair;
      };
    }

    getVec3(x: float, y: float, z: float): Jolt.Vec3 {
      const tempVec3 = this._tempVec3;
      tempVec3.Set(x, y, z);
      return tempVec3;
    }

    getRVec3(x: float, y: float, z: float): Jolt.RVec3 {
      const tempRVec3 = this._tempRVec3;
      tempRVec3.Set(x, y, z);
      return tempRVec3;
    }

    getQuat(x: float, y: float, z: float, w: float): Jolt.Quat {
      const tempQuat = this._tempQuat;
      tempQuat.Set(x, y, z, w);
      return tempQuat;
    }

    static getSharedData(
      runtimeScene: gdjs.RuntimeScene,
      behaviorName: string
    ): gdjs.Physics3DSharedData {
      if (!runtimeScene.physics3DSharedData) {
        const initialData =
          runtimeScene.getInitialSharedDataForBehavior(behaviorName);
        runtimeScene.physics3DSharedData = new gdjs.Physics3DSharedData(
          runtimeScene,
          initialData
        );
      }
      return runtimeScene.physics3DSharedData;
    }

    // There are 4 bits for static layers and 4 bits for dynamic layers.
    static readonly staticLayersMask = 0x0f;
    static readonly dynamicLayersMask = 0xf0;
    static readonly allLayersMask = 0xff;
    static readonly staticBroadPhaseLayerIndex = 1;
    static readonly dynamicBroadPhaseLayerIndex = 1;

    private static setupCollisionFiltering(settings: Jolt.JoltSettings): void {
      const objectFilter = new Jolt.ObjectLayerPairFilterMask();
      const staticBroadPhaseLayer = new Jolt.BroadPhaseLayer(
        gdjs.Physics3DSharedData.staticBroadPhaseLayerIndex
      );
      const dynamicBroadPhaseLayer = new Jolt.BroadPhaseLayer(
        gdjs.Physics3DSharedData.dynamicBroadPhaseLayerIndex
      );
      const broadPhaseLayerInterfaceMask =
        new Jolt.BroadPhaseLayerInterfaceMask(2);
      broadPhaseLayerInterfaceMask.ConfigureLayer(
        staticBroadPhaseLayer,
        gdjs.Physics3DSharedData.staticLayersMask,
        0
      );
      broadPhaseLayerInterfaceMask.ConfigureLayer(
        dynamicBroadPhaseLayer,
        gdjs.Physics3DSharedData.dynamicLayersMask,
        0
      );
      // BroadPhaseLayer have been copied into bpInterface
      Jolt.destroy(staticBroadPhaseLayer);
      Jolt.destroy(dynamicBroadPhaseLayer);

      settings.mObjectLayerPairFilter = objectFilter;
      settings.mBroadPhaseLayerInterface = broadPhaseLayerInterfaceMask;
      settings.mObjectVsBroadPhaseLayerFilter =
        new Jolt.ObjectVsBroadPhaseLayerFilterMask(
          broadPhaseLayerInterfaceMask
        );
    }

    /**
     * Add a physics object to the list of existing object.
     */
    addToBehaviorsList(physicsBehavior: gdjs.Physics3DRuntimeBehavior): void {
      this._registeredBehaviors.add(physicsBehavior);
    }

    /**
     * Remove a physics object to the list of existing object.
     */
    removeFromBehaviorsList(
      physicsBehavior: gdjs.Physics3DRuntimeBehavior
    ): void {
      this._registeredBehaviors.delete(physicsBehavior);
    }

    registerBody(
      physicsBehavior: gdjs.Physics3DRuntimeBehavior,
      body: Jolt.Body
    ): void {
      const bodyId = body.GetID();
      this._behaviorsByBodyId.set(
        bodyId.GetIndexAndSequenceNumber(),
        physicsBehavior
      );
      Jolt.destroy(bodyId);
    }

    unregisterBody(body: Jolt.Body): void {
      const bodyId = body.GetID();
      this._behaviorsByBodyId.delete(bodyId.GetIndexAndSequenceNumber());
      Jolt.destroy(bodyId);
    }

    queueBodyAddition(body: Jolt.Body): void {
      const bodyId = body.GetID();
      this._pendingBodyIds.push_back(bodyId);
      Jolt.destroy(bodyId);
    }

    cancelPendingBodyAddition(bodyIdValue: number): void {
      const remainingIds: number[] = [];
      let didRemoveBody = false;
      for (let index = 0; index < this._pendingBodyIds.size(); index++) {
        const bodyId = this._pendingBodyIds.at(index);
        const value = bodyId.GetIndexAndSequenceNumber();
        Jolt.destroy(bodyId);
        if (value === bodyIdValue) didRemoveBody = true;
        else remainingIds.push(value);
      }
      if (!didRemoveBody) return;
      this._pendingBodyIds.clear();
      for (const value of remainingIds) {
        const bodyId = new Jolt.BodyID(value);
        this._pendingBodyIds.push_back(bodyId);
        Jolt.destroy(bodyId);
      }
    }

    flushPendingBodyAdditions(): void {
      const bodyCount = this._pendingBodyIds.size();
      if (bodyCount === 0) return;
      const bodyIdMemory = this._pendingBodyIds.data();
      const addState = this.bodyInterface.AddBodiesPrepare(
        bodyIdMemory,
        bodyCount
      );
      this.bodyInterface.AddBodiesFinalize(
        bodyIdMemory,
        bodyCount,
        addState,
        Jolt.EActivation_Activate
      );
      Jolt.destroy(bodyIdMemory);
      this._pendingBodyIds.clear();
    }

    getActiveBodyCount(): integer {
      return this.physicsSystem.GetNumActiveBodies(Jolt.EBodyType_RigidBody);
    }

    acquireSharedShape(key: string, createShape: () => Jolt.Shape): Jolt.Shape {
      let entry = this._sharedShapes.get(key);
      if (!entry) {
        const shape = createShape();
        shape.AddRef();
        entry = { shape, users: 0 };
        this._sharedShapes.set(key, entry);
      } else {
        entry.shape.AddRef();
      }
      entry.users++;
      return entry.shape;
    }

    releaseSharedShape(key: string): void {
      const entry = this._sharedShapes.get(key);
      if (!entry) return;
      entry.users--;
      if (entry.users > 0) return;
      entry.shape.Release();
      this._sharedShapes.delete(key);
    }

    releaseAllSharedShapes(): void {
      for (const { shape } of this._sharedShapes.values()) shape.Release();
      this._sharedShapes.clear();
    }

    step(deltaTime: float): void {
      for (const physicsBehavior of this._registeredBehaviors) {
        physicsBehavior._contactsStartedThisFrame.length = 0;
        physicsBehavior._contactsEndedThisFrame.length = 0;
      }
      for (const physicsBehavior of this._registeredBehaviors) {
        physicsBehavior.updateBodyFromObject(deltaTime);
        const owner = physicsBehavior.owner3D;
        if (physicsBehavior.isKinematic() && owner.hasEstimatedVelocity()) {
          // Set the velocity declared by other movement behavior to allow
          // realistic collision forces.
          // It's only done for kinematic bodies because:
          // - static bodies are not supposed to move
          // - dynamics bodies are meant to only be moved by physics
          physicsBehavior.setLinearVelocityX(owner.getEstimatedVelocityX());
          physicsBehavior.setLinearVelocityY(owner.getEstimatedVelocityY());
          physicsBehavior.setLinearVelocityZ(owner.getEstimatedVelocityZ());
        }
      }
      for (const physics3DHook of this._physics3DHooks) {
        physics3DHook.doBeforePhysicsStep(deltaTime);
      }
      this.flushPendingBodyAdditions();

      const numSteps = deltaTime > 1.0 / 55.0 ? 2 : 1;
      const stepStart =
        typeof performance !== 'undefined' ? performance.now() : Date.now();
      this.jolt.Step(deltaTime, numSteps);
      this.lastStepDurationMs =
        (typeof performance !== 'undefined' ? performance.now() : Date.now()) -
        stepStart;
      this.stepped = true;

      // Read transforms only for active rigid bodies. Bodies are not deleted
      // during this post-step synchronization pass.
      this._activeBodyIds.clear();
      this.physicsSystem.GetActiveBodies(
        Jolt.EBodyType_RigidBody,
        this._activeBodyIds
      );
      for (let index = 0; index < this._activeBodyIds.size(); index++) {
        const bodyId = this._activeBodyIds.at(index);
        const physicsBehavior = this._behaviorsByBodyId.get(
          bodyId.GetIndexAndSequenceNumber()
        );
        Jolt.destroy(bodyId);
        if (!physicsBehavior) continue;
        const owner = physicsBehavior.owner3D;
        if (!physicsBehavior.isKinematic() || !owner.hasEstimatedVelocity()) {
          physicsBehavior.updateObjectFromBody();
        }
      }
      for (const physicsBehavior of this._registeredBehaviors) {
        physicsBehavior.owner3D.resetEstimatedVelocity();
      }
    }

    /**
     * A hook must typically be registered by a behavior that requires this one
     * in its onCreate function.
     * The hook must stay forever to avoid side effects like a hooks order
     * change. To handle deactivated behavior, the hook can check that its
     * behavior is activated before doing anything.
     */
    registerHook(hook: gdjs.Physics3DRuntimeBehavior.Physics3DHook) {
      this._physics3DHooks.push(hook);
    }
  }
  export namespace physics3d {
    export const getActiveBodyCount = (runtimeScene: RuntimeScene): number =>
      runtimeScene.physics3DSharedData
        ? runtimeScene.physics3DSharedData.getActiveBodyCount()
        : 0;

    export const getLastStepDurationMs = (
      runtimeScene: RuntimeScene
    ): number =>
      runtimeScene.physics3DSharedData
        ? runtimeScene.physics3DSharedData.lastStepDurationMs
        : 0;
  }

  gdjs.registerRuntimeSceneUnloadedCallback(function (runtimeScene) {
    const physics3DSharedData = runtimeScene.physics3DSharedData;
    if (physics3DSharedData) {
      Jolt.destroy(physics3DSharedData.contactListener);
      Jolt.destroy(physics3DSharedData._tempVec3);
      Jolt.destroy(physics3DSharedData._tempRVec3);
      Jolt.destroy(physics3DSharedData._tempQuat);
      Jolt.destroy(physics3DSharedData._activeBodyIds);
      Jolt.destroy(physics3DSharedData._pendingBodyIds);
      physics3DSharedData._behaviorsByBodyId.clear();
      physics3DSharedData.releaseAllSharedShapes();
      Jolt.destroy(physics3DSharedData.jolt);
      runtimeScene.physics3DSharedData = null;
    }
  });

  /**
   * @category Behaviors > Physics 3D
   */
  export class Physics3DRuntimeBehavior extends gdjs.RuntimeBehavior {
    bodyUpdater: gdjs.Physics3DRuntimeBehavior.BodyUpdater;
    collisionChecker: gdjs.Physics3DRuntimeBehavior.CollisionChecker;
    owner3D: gdjs.RuntimeObject3D;

    bodyType: string;
    bullet: boolean;
    fixedRotation: boolean;
    _shape: string;
    private meshShapeResourceName: string;
    meshColliderType: string;
    meshColliderSimplifyRatio: float;
    meshColliderMaxVertices: integer;
    meshColliderMaxHulls: integer;
    private _meshColliderWarningShown = false;
    private _pendingShapeSettingsToDestroy: Array<Jolt.ShapeSettings> = [];
    private shapeOrientation: string;
    private shapeDimensionA: float;
    private shapeDimensionB: float;
    private shapeDimensionC: float;
    private shapeOffsetX: float;
    private shapeOffsetY: float;
    shapeOffsetZ: float;
    private massCenterOffsetX: float;
    private massCenterOffsetY: float;
    private massCenterOffsetZ: float;
    private density: float;
    massOverride: float;
    friction: float;
    restitution: float;
    linearDamping: float;
    angularDamping: float;
    gravityScale: float;
    private layers: integer;
    private masks: integer;
    shapeScale: number = 1;

    /**
     * Array containing the beginning of contacts reported by onContactBegin. Each contact
     * should be unique to avoid recording glitches where the object loses and regain
     * contact between two frames. The array is updated each time the method
     * onContactBegin is called by the listener, which is only called when stepping
     * the world i.e. in the first preEvent called by a physics behavior. This array is
     * cleared just before stepping the world.
     */
    _contactsStartedThisFrame: Array<Physics3DRuntimeBehavior> = [];

    /**
     * Array containing the end of contacts reported by onContactEnd. The array is updated
     * each time the method onContactEnd is called by the listener, which can be called at
     * any time. This array is cleared just before stepping the world.
     */
    _contactsEndedThisFrame: Array<Physics3DRuntimeBehavior> = [];

    /**
     * Array containing the exact current contacts with the objects. It is updated
     * each time the methods onContactBegin and onContactEnd are called by the contact
     * listener.
     */
    _currentContacts: Array<Physics3DRuntimeBehavior> = [];

    private _destroyedDuringFrameLogic: boolean = false;
    _body: Jolt.Body | null = null;
    private _shapeCacheKey: string | null = null;
    private _pendingShapeCacheKey: string | null = null;
    /**
     * When set to `true` the body will be recreated before the next physics step.
     */
    private _needToRecreateBody: boolean = false;
    /**
     * When set to `true` the shape will be recreated before the next physics step.
     */
    _needToRecreateShape: boolean = false;

    _shapeHalfWidth: float = 0;
    _shapeHalfHeight: float = 0;
    /**
     * Used by {@link gdjs.PhysicsCharacter3DRuntimeBehavior} to convert coordinates.
     */
    _shapeHalfDepth: float = 0;

    /**
     * The behaviors handling the body themselves when they are activated, like
     * {@link gdjs.PhysicsCharacter3DRuntimeBehavior}.
     */
    private _bodyHandlingBehaviors: Array<gdjs.RuntimeBehavior> = [];

    /**
     * The body type set in the editor. It's the one used while a behavior
     * handles the body.
     */
    private _initialBodyType: string;

    /** The surface used as shape, if the object gives one (see `gdjs.Surface`). */
    private _surface: gdjs.Surface | null = null;
    private _surfaceVersion: integer = 0;
    /** The height field of the shape, changed in place when the surface changes. */
    private _heightFieldShape: Jolt.HeightFieldShape | null = null;
    private _heightFieldColumns: integer = 0;
    private _heightFieldRows: integer = 0;
    private _heightFieldDepth: float = 0;
    private _changedHeightSamples: Jolt.ArrayFloat | null = null;

    /**
     * sharedData is a reference to the shared data of the scene, that registers
     * every physics behavior that is created so that collisions can be cleared
     * before stepping the world.
     */
    _sharedData: Physics3DSharedData;

    _objectOldX: float = 0;
    _objectOldY: float = 0;
    _objectOldZ: float = 0;
    _objectOldRotationX: float = 0;
    _objectOldRotationY: float = 0;
    _objectOldRotationZ: float = 0;
    _objectOldWidth: float = 0;
    _objectOldHeight: float = 0;
    _objectOldDepth: float = 0;

    constructor(
      instanceContainer: gdjs.RuntimeInstanceContainer,
      behaviorData,
      owner: gdjs.RuntimeObject3D
    ) {
      super(instanceContainer, behaviorData, owner);
      this.bodyUpdater = new gdjs.Physics3DRuntimeBehavior.DefaultBodyUpdater(
        this
      );
      this.collisionChecker =
        new gdjs.Physics3DRuntimeBehavior.DefaultCollisionChecker(this);
      this.owner3D = owner;
      this.bodyType = behaviorData.bodyType;
      this._initialBodyType = behaviorData.bodyType;
      this.bullet = behaviorData.bullet;
      this.fixedRotation = behaviorData.fixedRotation;
      const requestedShape = behaviorData.shape || 'Auto';
      this._shape =
        requestedShape === 'Auto'
          ? isModel3D(owner)
            ? 'Mesh'
            : 'Box'
          : requestedShape;
      this.meshShapeResourceName = behaviorData.meshShapeResourceName || '';
      this.meshColliderType = behaviorData.meshColliderType || 'Auto';
      this.meshColliderSimplifyRatio = Math.max(
        0.05,
        Math.min(1, behaviorData.meshColliderSimplifyRatio ?? 1)
      );
      this.meshColliderMaxVertices = Math.max(
        8,
        Math.min(64, behaviorData.meshColliderMaxVertices ?? 64)
      );
      this.meshColliderMaxHulls = Math.max(
        1,
        Math.min(32, behaviorData.meshColliderMaxHulls ?? 16)
      );
      this.shapeOrientation =
        behaviorData.shape === 'Box' ? 'Z' : behaviorData.shapeOrientation;
      this.shapeDimensionA = behaviorData.shapeDimensionA;
      this.shapeDimensionB = behaviorData.shapeDimensionB;
      this.shapeDimensionC = behaviorData.shapeDimensionC;
      this.shapeOffsetX = behaviorData.shapeOffsetX || 0;
      this.shapeOffsetY = behaviorData.shapeOffsetY || 0;
      this.shapeOffsetZ = behaviorData.shapeOffsetZ || 0;
      this.massCenterOffsetX = behaviorData.massCenterOffsetX || 0;
      this.massCenterOffsetY = behaviorData.massCenterOffsetY || 0;
      this.massCenterOffsetZ = behaviorData.massCenterOffsetZ || 0;
      this.density = Math.max(0.0001, behaviorData.density);
      this.massOverride = behaviorData.massOverride || 0;
      this.friction = behaviorData.friction;
      this.restitution = behaviorData.restitution;
      this.linearDamping = Math.max(0, behaviorData.linearDamping);
      this.angularDamping = Math.max(0, behaviorData.angularDamping);
      this.gravityScale = behaviorData.gravityScale;
      this.layers = behaviorData.layers;
      this.masks = behaviorData.masks;
      this._sharedData = Physics3DSharedData.getSharedData(
        instanceContainer.getScene(),
        behaviorData.name
      );
      this._sharedData.addToBehaviorsList(this);
    }

    private getVec3(x: float, y: float, z: float): Jolt.Vec3 {
      const tempVec3 = this._sharedData._tempVec3;
      tempVec3.Set(x, y, z);
      return tempVec3;
    }

    private getRVec3(x: float, y: float, z: float): Jolt.RVec3 {
      const tempRVec3 = this._sharedData._tempRVec3;
      tempRVec3.Set(x, y, z);
      return tempRVec3;
    }

    private getQuat(x: float, y: float, z: float, w: float): Jolt.Quat {
      const tempQuat = this._sharedData._tempQuat;
      tempQuat.Set(x, y, z, w);
      return tempQuat;
    }

    override applyBehaviorOverriding(behaviorData): boolean {
      if (behaviorData.bullet !== undefined) {
        this.setBullet(behaviorData.bullet);
      }
      if (behaviorData.fixedRotation !== undefined) {
        this.setFixedRotation(behaviorData.fixedRotation);
      }
      if (behaviorData.shapeDimensionA !== undefined) {
        this.shapeDimensionA = behaviorData.shapeDimensionA;
        this._needToRecreateShape = true;
      }
      if (behaviorData.shapeDimensionB !== undefined) {
        this.shapeDimensionB = behaviorData.shapeDimensionB;
        this._needToRecreateShape = true;
      }
      if (behaviorData.meshColliderType !== undefined) {
        this.setMeshColliderType(behaviorData.meshColliderType);
      }
      if (behaviorData.meshColliderSimplifyRatio !== undefined) {
        this.setMeshColliderSimplifyRatio(
          behaviorData.meshColliderSimplifyRatio
        );
      }
      if (behaviorData.meshColliderMaxVertices !== undefined) {
        this.setMeshColliderMaxVertices(behaviorData.meshColliderMaxVertices);
      }
      if (behaviorData.meshColliderMaxHulls !== undefined) {
        this.setMeshColliderMaxHulls(behaviorData.meshColliderMaxHulls);
      }
      if (behaviorData.density !== undefined) {
        this.setDensity(behaviorData.density);
      }
      if (behaviorData.friction !== undefined) {
        this.setFriction(behaviorData.friction);
      }
      if (behaviorData.restitution !== undefined) {
        this.setRestitution(behaviorData.restitution);
      }
      if (behaviorData.linearDamping !== undefined) {
        this.setLinearDamping(behaviorData.linearDamping);
      }
      if (behaviorData.angularDamping !== undefined) {
        this.setAngularDamping(behaviorData.angularDamping);
      }
      if (behaviorData.gravityScale !== undefined) {
        this.setGravityScale(behaviorData.gravityScale);
      }

      // TODO: make these properties updatable.
      if (behaviorData.layers !== undefined) {
        return false;
      }
      if (behaviorData.masks !== undefined) {
        return false;
      }
      if (behaviorData.vertices !== undefined) {
        return false;
      }
      if (behaviorData.bodyType !== undefined) {
        return false;
      }
      if (behaviorData.shape !== undefined) {
        return false;
      }
      return true;
    }

    override getNetworkSyncData(
      options: GetNetworkSyncDataOptions
    ): Physics3DNetworkSyncData {
      let bodyProps;
      if (this._body) {
        const position = this._body.GetPosition();
        const rotation = this._body.GetRotation();
        const linearVelocity = this._body.GetLinearVelocity();
        const angularVelocity = this._body.GetAngularVelocity();
        bodyProps = {
          px: position.GetX(),
          py: position.GetY(),
          pz: position.GetZ(),
          rx: rotation.GetX(),
          ry: rotation.GetY(),
          rz: rotation.GetZ(),
          rw: rotation.GetW(),
          lvx: linearVelocity.GetX(),
          lvy: linearVelocity.GetY(),
          lvz: linearVelocity.GetZ(),
          avx: angularVelocity.GetX(),
          avy: angularVelocity.GetY(),
          avz: angularVelocity.GetZ(),
          aw: this._body.IsActive(),
        };
      } else {
        bodyProps = {
          px: undefined,
          py: undefined,
          pz: undefined,
          rx: undefined,
          ry: undefined,
          rz: undefined,
          rw: undefined,
          lvx: undefined,
          lvy: undefined,
          lvz: undefined,
          avx: undefined,
          avy: undefined,
          avz: undefined,
          aw: undefined,
        };
      }
      return {
        ...super.getNetworkSyncData(options),
        props: {
          ...bodyProps,
          layers: this.layers,
          masks: this.masks,
          bodyType: this.bodyType,
        },
      };
    }

    override updateFromNetworkSyncData(
      networkSyncData: Physics3DNetworkSyncData,
      options: UpdateFromNetworkSyncDataOptions
    ) {
      super.updateFromNetworkSyncData(networkSyncData, options);

      const behaviorSpecificProps = networkSyncData.props;

      if (behaviorSpecificProps.layers !== undefined) {
        this.layers = behaviorSpecificProps.layers;
      }
      if (behaviorSpecificProps.masks !== undefined) {
        this.masks = behaviorSpecificProps.masks;
      }
      if (behaviorSpecificProps.bodyType !== undefined) {
        this.bodyType = behaviorSpecificProps.bodyType;
      }

      this._needToRecreateShape = true;
      this._needToRecreateBody = true;
      this.updateBodyFromObject();

      if (!this._body) return;

      if (
        behaviorSpecificProps.px !== undefined &&
        behaviorSpecificProps.py !== undefined &&
        behaviorSpecificProps.pz !== undefined
      ) {
        this._sharedData.bodyInterface.SetPosition(
          this._body.GetID(),
          this.getRVec3(
            behaviorSpecificProps.px,
            behaviorSpecificProps.py,
            behaviorSpecificProps.pz
          ),
          Jolt.EActivation_DontActivate
        );
      }
      if (
        behaviorSpecificProps.rx !== undefined &&
        behaviorSpecificProps.ry !== undefined &&
        behaviorSpecificProps.rz !== undefined &&
        behaviorSpecificProps.rw !== undefined
      ) {
        this._sharedData.bodyInterface.SetRotation(
          this._body.GetID(),
          this.getQuat(
            behaviorSpecificProps.rx,
            behaviorSpecificProps.ry,
            behaviorSpecificProps.rz,
            behaviorSpecificProps.rw
          ),
          Jolt.EActivation_DontActivate
        );
      }
      if (
        behaviorSpecificProps.lvx !== undefined &&
        behaviorSpecificProps.lvy !== undefined &&
        behaviorSpecificProps.lvz !== undefined
      ) {
        this._sharedData.bodyInterface.SetLinearVelocity(
          this._body.GetID(),
          this.getVec3(
            behaviorSpecificProps.lvx,
            behaviorSpecificProps.lvy,
            behaviorSpecificProps.lvz
          )
        );
      }
      if (
        behaviorSpecificProps.avx !== undefined &&
        behaviorSpecificProps.avy !== undefined &&
        behaviorSpecificProps.avz !== undefined
      ) {
        this._sharedData.bodyInterface.SetAngularVelocity(
          this._body.GetID(),
          this.getVec3(
            behaviorSpecificProps.avx,
            behaviorSpecificProps.avy,
            behaviorSpecificProps.avz
          )
        );
      }
    }

    override onDeActivate() {
      this._sharedData.removeFromBehaviorsList(this);
      this._destroyBody();
    }

    override onActivate() {
      this._sharedData.addToBehaviorsList(this);
    }

    override onDestroy() {
      this._destroyedDuringFrameLogic = true;
      this.onDeActivate();
    }

    _destroyBody() {
      this.bodyUpdater.destroyBody();
      this._heightFieldShape = null;
      if (this._changedHeightSamples) {
        Jolt.destroy(this._changedHeightSamples);
        this._changedHeightSamples = null;
      }
      this._contactsEndedThisFrame.length = 0;
      this._contactsStartedThisFrame.length = 0;
      this._currentContacts.length = 0;
    }

    resetToDefaultBodyUpdater() {
      this.bodyUpdater = new gdjs.Physics3DRuntimeBehavior.DefaultBodyUpdater(
        this
      );
    }

    resetToDefaultCollisionChecker() {
      this.collisionChecker =
        new gdjs.Physics3DRuntimeBehavior.DefaultCollisionChecker(this);
    }

    createShape(): Jolt.Shape {
      const cacheKey = this._getBoxShapeCacheKey();
      if (cacheKey) {
        this._updateBoxShapeHalfExtents();
        this._pendingShapeCacheKey = cacheKey;
        return this._sharedData.acquireSharedShape(cacheKey, () =>
          this._createShapeWithoutCache()
        );
      }
      this._pendingShapeCacheKey = null;
      return this._createShapeWithoutCache();
    }

    private _createShapeWithoutCache(): Jolt.Shape {
      const surfaceShape = this._createSurfaceShape();
      if (surfaceShape) {
        return surfaceShape;
      }
      try {
        if (
          this.massCenterOffsetX === 0 &&
          this.massCenterOffsetY === 0 &&
          this.massCenterOffsetZ === 0
        ) {
          return this.createShapeWithoutMassCenterOffset();
        }
        const rotatedShapeSettings =
          this._createNewShapeSettingsWithoutMassCenterOffset();
        const shapeScale = this.shapeScale * this._sharedData.worldInvScale;
        const offsetCenterShapeSettings =
          new Jolt.OffsetCenterOfMassShapeSettings(
            this.getVec3(
              this.massCenterOffsetX * shapeScale,
              this.massCenterOffsetY * shapeScale,
              this.massCenterOffsetZ * shapeScale
            ),
            rotatedShapeSettings
          );
        try {
          return this._createShapeFromSettings(offsetCenterShapeSettings);
        } finally {
          Jolt.destroy(offsetCenterShapeSettings);
          Jolt.destroy(rotatedShapeSettings);
        }
      } catch (error) {
        if (this._shape !== 'Mesh') throw error;
        console.warn(
          'Physics3D: Failed to create the model mesh collider; using a box collider instead.',
          error
        );
        const width = Math.max(
          this.owner3D.getWidth() * this._sharedData.worldInvScale,
          this._sharedData.worldInvScale
        );
        const height = Math.max(
          this.owner3D.getHeight() * this._sharedData.worldInvScale,
          this._sharedData.worldInvScale
        );
        const depth = Math.max(
          this.owner3D.getDepth() * this._sharedData.worldInvScale,
          this._sharedData.worldInvScale
        );
        const fallbackSettings = new Jolt.BoxShapeSettings(
          this.getVec3(width / 2, height / 2, depth / 2),
          0
        );
        this._pendingShapeSettingsToDestroy.push(fallbackSettings);
        this._shapeHalfWidth = width / 2;
        this._shapeHalfHeight = height / 2;
        this._shapeHalfDepth = depth / 2;
        const shapeScale = this.shapeScale * this._sharedData.worldInvScale;
        const fallbackRotatedSettings = new Jolt.RotatedTranslatedShapeSettings(
          this.getVec3(
            this.shapeOffsetX * shapeScale,
            this.shapeOffsetY * shapeScale,
            this.shapeOffsetZ * shapeScale
          ),
          this.getQuat(0, 0, 0, 1),
          fallbackSettings
        );
        if (
          this.massCenterOffsetX === 0 &&
          this.massCenterOffsetY === 0 &&
          this.massCenterOffsetZ === 0
        ) {
          try {
            return this._createShapeFromSettings(fallbackRotatedSettings);
          } finally {
            Jolt.destroy(fallbackRotatedSettings);
          }
        }
        const fallbackOffsetSettings = new Jolt.OffsetCenterOfMassShapeSettings(
          this.getVec3(
            this.massCenterOffsetX * shapeScale,
            this.massCenterOffsetY * shapeScale,
            this.massCenterOffsetZ * shapeScale
          ),
          fallbackRotatedSettings
        );
        try {
          return this._createShapeFromSettings(fallbackOffsetSettings);
        } finally {
          Jolt.destroy(fallbackOffsetSettings);
          Jolt.destroy(fallbackRotatedSettings);
        }
      }
    }

    createShapeWithoutMassCenterOffset(): Jolt.Shape {
      const rotatedShapeSettings =
        this._createNewShapeSettingsWithoutMassCenterOffset();
      try {
        return this._createShapeFromSettings(rotatedShapeSettings);
      } finally {
        Jolt.destroy(rotatedShapeSettings);
      }
    }

    private _createShapeFromSettings(settings: Jolt.ShapeSettings): Jolt.Shape {
      let result: Jolt.ShapeResult;
      try {
        result = settings.Create();
      } finally {
        for (
          let index = this._pendingShapeSettingsToDestroy.length - 1;
          index >= 0;
          index--
        ) {
          Jolt.destroy(this._pendingShapeSettingsToDestroy[index]);
        }
        this._pendingShapeSettingsToDestroy.length = 0;
      }
      if (!result.IsValid()) {
        Jolt.destroy(result);
        throw new Error('Jolt failed to create a collision shape.');
      }
      const shape = result.Get();
      shape.AddRef();
      Jolt.destroy(result);
      return shape;
    }

    private _getBoxShapeCacheKey(): string | null {
      if (this._shape !== 'Box' || this.owner.getSurface()) return null;
      return JSON.stringify([
        this._shape,
        this.owner3D.getWidth(),
        this.owner3D.getHeight(),
        this.owner3D.getDepth(),
        this.shapeScale,
        this.shapeDimensionA,
        this.shapeDimensionB,
        this.shapeDimensionC,
        this.shapeOrientation,
        this.shapeOffsetX,
        this.shapeOffsetY,
        this.shapeOffsetZ,
        this.massCenterOffsetX,
        this.massCenterOffsetY,
        this.massCenterOffsetZ,
        this.density,
        this._sharedData.worldInvScale,
      ]);
    }

    private _updateBoxShapeHalfExtents(): void {
      let width = this.owner3D.getWidth() * this._sharedData.worldInvScale;
      let height = this.owner3D.getHeight() * this._sharedData.worldInvScale;
      let depth = this.owner3D.getDepth() * this._sharedData.worldInvScale;
      if (this.shapeOrientation === 'X') {
        const swap = depth;
        depth = width;
        width = swap;
      } else if (this.shapeOrientation === 'Y') {
        const swap = depth;
        depth = height;
        height = swap;
      }
      const scale = this.shapeScale * this._sharedData.worldInvScale;
      const onePixel = this._sharedData.worldInvScale;
      this._shapeHalfWidth =
        (this.shapeDimensionA > 0
          ? this.shapeDimensionA * scale
          : width > 0
            ? width
            : onePixel) / 2;
      this._shapeHalfHeight =
        (this.shapeDimensionB > 0
          ? this.shapeDimensionB * scale
          : height > 0
            ? height
            : onePixel) / 2;
      this._shapeHalfDepth =
        (this.shapeDimensionC > 0
          ? this.shapeDimensionC * scale
          : depth > 0
            ? depth
            : onePixel) / 2;
    }

    releaseShapeAfterUse(shape: Jolt.Shape): void {
      shape.Release();
      const previousCacheKey = this._shapeCacheKey;
      this._shapeCacheKey = this._pendingShapeCacheKey;
      this._pendingShapeCacheKey = null;
      if (previousCacheKey) {
        this._sharedData.releaseSharedShape(previousCacheKey);
      }
    }

    releaseCurrentShape(): void {
      if (this._shapeCacheKey) {
        this._sharedData.releaseSharedShape(this._shapeCacheKey);
        this._shapeCacheKey = null;
      }
      this._pendingShapeCacheKey = null;
    }

    private _createNewShapeSettingsWithoutMassCenterOffset(): Jolt.RotatedTranslatedShapeSettings {
      let width = this.owner3D.getWidth() * this._sharedData.worldInvScale;
      let height = this.owner3D.getHeight() * this._sharedData.worldInvScale;
      let depth = this.owner3D.getDepth() * this._sharedData.worldInvScale;
      if (this.shapeOrientation === 'X') {
        const swap = depth;
        depth = width;
        width = swap;
      } else if (this.shapeOrientation === 'Y') {
        const swap = depth;
        depth = height;
        height = swap;
      }

      const shapeScale = this.shapeScale * this._sharedData.worldInvScale;

      const shapeDimensionA = this.shapeDimensionA * shapeScale;
      const shapeDimensionB = this.shapeDimensionB * shapeScale;
      const shapeDimensionC = this.shapeDimensionC * shapeScale;

      const onePixel = this._sharedData.worldInvScale;

      let shapeSettings: Jolt.ShapeSettings;
      /** This is fine only because no other Quat is used locally. */
      let quat: Jolt.Quat;
      if (this._shape === 'Mesh' && isModel3D(this.owner)) {
        const meshShapeSettings: Array<Jolt.ShapeSettings> = gdjs.staticArray(
          Physics3DRuntimeBehavior.prototype
            ._createNewShapeSettingsWithoutMassCenterOffset
        );
        this.getMeshShapeSettings(
          this.owner,
          width,
          height,
          depth,
          meshShapeSettings
        );
        if (meshShapeSettings.length === 1) {
          shapeSettings = meshShapeSettings[0];
        } else if (meshShapeSettings.length > 1) {
          const meshColliderType = this._getResolvedMeshColliderType();
          const compoundShapeSettings =
            this.bodyType === 'Static' && meshColliderType === 'Triangle Mesh'
              ? new Jolt.StaticCompoundShapeSettings()
              : new Jolt.MutableCompoundShapeSettings();
          for (let index = 0; index < meshShapeSettings.length; index++) {
            compoundShapeSettings.AddShapeShapeSettings(
              this.getVec3(0, 0, 0),
              this.getQuat(0, 0, 0, 1),
              meshShapeSettings[index],
              index
            );
            this._pendingShapeSettingsToDestroy.push(meshShapeSettings[index]);
          }
          shapeSettings = compoundShapeSettings;
        } else {
          shapeSettings = new Jolt.BoxShapeSettings(
            this.getVec3(width / 2, height / 2, depth / 2),
            0
          );
          this._shapeHalfWidth = width / 2;
          this._shapeHalfHeight = height / 2;
          this._shapeHalfDepth = depth / 2;
        }
        meshShapeSettings.length = 0;
        quat = this.getQuat(0, 0, 0, 1);
      } else {
        let convexShapeSettings: Jolt.ConvexShapeSettings;
        if (this._shape === 'Box') {
          const boxWidth =
            shapeDimensionA > 0
              ? shapeDimensionA
              : width > 0
                ? width
                : onePixel;
          const boxHeight =
            shapeDimensionB > 0
              ? shapeDimensionB
              : height > 0
                ? height
                : onePixel;
          const boxDepth =
            shapeDimensionC > 0
              ? shapeDimensionC
              : depth > 0
                ? depth
                : onePixel;
          // The convex radius should not eat up the whole volume.
          const convexRadius = Math.min(
            onePixel,
            Math.min(boxWidth, boxHeight, boxDepth) / 4
          );
          convexShapeSettings = new Jolt.BoxShapeSettings(
            this.getVec3(boxWidth / 2, boxHeight / 2, boxDepth / 2),
            convexRadius
          );
          quat = this.getQuat(0, 0, 0, 1);
          this._shapeHalfWidth = boxWidth / 2;
          this._shapeHalfHeight = boxHeight / 2;
          this._shapeHalfDepth = boxDepth / 2;
        } else if (this._shape === 'Capsule') {
          const radius =
            shapeDimensionA > 0
              ? shapeDimensionA
              : width > 0
                ? Math.sqrt(width * height) / 2
                : onePixel;
          const capsuleDepth =
            shapeDimensionB > 0
              ? shapeDimensionB
              : depth > 0
                ? depth
                : onePixel;
          convexShapeSettings = new Jolt.CapsuleShapeSettings(
            Math.max(0, capsuleDepth / 2 - radius),
            radius
          );
          quat = this._getShapeOrientationQuat();
          this._shapeHalfWidth =
            this.shapeOrientation === 'X' ? capsuleDepth / 2 : radius;
          this._shapeHalfHeight =
            this.shapeOrientation === 'Y' ? capsuleDepth / 2 : radius;
          this._shapeHalfDepth =
            this.shapeOrientation === 'Z' ? capsuleDepth / 2 : radius;
        } else if (this._shape === 'Cylinder') {
          const radius =
            shapeDimensionA > 0
              ? shapeDimensionA
              : width > 0
                ? Math.sqrt(width * height) / 2
                : onePixel;
          const cylinderDepth =
            shapeDimensionB > 0
              ? shapeDimensionB
              : depth > 0
                ? depth
                : onePixel;
          // The convex radius should not eat up the whole volume.
          const convexRadius = Math.min(
            onePixel,
            Math.min(cylinderDepth, radius) / 4
          );
          convexShapeSettings = new Jolt.CylinderShapeSettings(
            cylinderDepth / 2,
            radius,
            convexRadius
          );
          quat = this._getShapeOrientationQuat();
          this._shapeHalfWidth =
            this.shapeOrientation === 'X' ? cylinderDepth / 2 : radius;
          this._shapeHalfHeight =
            this.shapeOrientation === 'Y' ? cylinderDepth / 2 : radius;
          this._shapeHalfDepth =
            this.shapeOrientation === 'Z' ? cylinderDepth / 2 : radius;
        } else {
          // Create a 'Sphere' by default.
          const radius =
            shapeDimensionA > 0
              ? shapeDimensionA
              : width > 0
                ? Math.pow(width * height * depth, 1 / 3) / 2
                : onePixel;
          convexShapeSettings = new Jolt.SphereShapeSettings(radius);
          quat = this.getQuat(0, 0, 0, 1);
          this._shapeHalfWidth = radius;
          this._shapeHalfHeight = radius;
          this._shapeHalfDepth = radius;
        }
        convexShapeSettings.mDensity = this.density;
        shapeSettings = convexShapeSettings;
      }
      const rotatedShapeSettings = new Jolt.RotatedTranslatedShapeSettings(
        this.getVec3(
          this.shapeOffsetX * shapeScale,
          this.shapeOffsetY * shapeScale,
          this.shapeOffsetZ * shapeScale
        ),
        quat,
        shapeSettings
      );
      this._pendingShapeSettingsToDestroy.push(shapeSettings);
      return rotatedShapeSettings;
    }

    /**
     * Objects giving their surface (see `gdjs.RuntimeObject.getSurface`) use
     * it instead of the shape properties.
     */
    private _createSurfaceShape(): Jolt.Shape | null {
      const surface = this.owner.getSurface();
      this._surface = surface;
      this._heightFieldShape = null;
      if (!surface) {
        return null;
      }
      this._surfaceVersion = surface.getVersion();
      const heightField = surface.getHeightField();
      const triangles = heightField ? null : surface.getTriangles();
      if (!heightField && !triangles) {
        return null;
      }
      const { worldInvScale } = this._sharedData;
      const width = this.owner3D.getWidth() * worldInvScale;
      const height = this.owner3D.getHeight() * worldInvScale;
      const depth = this.owner3D.getDepth() * worldInvScale;
      this._shapeHalfWidth = width / 2;
      this._shapeHalfHeight = height / 2;
      this._shapeHalfDepth = depth / 2;
      const surfaceShapeSettings = heightField
        ? this._createHeightFieldShapeSettings(
            heightField,
            width,
            height,
            depth
          )
        : this._createTrianglesShapeSettings(triangles!, width, height, depth);
      const shapeSettings = new Jolt.RotatedTranslatedShapeSettings(
        this.getVec3(0, 0, 0),
        heightField
          ? // Heights of Jolt height fields are along Y: a quarter turn
            // around X puts them along Z.
            this.getQuat(Math.SQRT1_2, 0, 0, Math.SQRT1_2)
          : this.getQuat(0, 0, 0, 1),
        surfaceShapeSettings
      );
      const shape = this._createShapeFromSettings(shapeSettings);
      Jolt.destroy(shapeSettings);
      if (heightField) {
        this._heightFieldShape = Jolt.castObject(
          Jolt.castObject(shape, Jolt.RotatedTranslatedShape).GetInnerShape(),
          Jolt.HeightFieldShape
        );
        this._heightFieldColumns = heightField.columns;
        this._heightFieldRows = heightField.rows;
        this._heightFieldDepth = depth;
      }
      return shape;
    }

    private _createHeightFieldShapeSettings(
      heightField: gdjs.SurfaceHeightField,
      width: float,
      height: float,
      depth: float
    ): Jolt.HeightFieldShapeSettings {
      const { columns, rows } = heightField;
      // Heights can only be changed in place when the sample count is a power
      // of 2: extra samples have no collision.
      const sampleCount = Math.max(
        4,
        Math.pow(2, Math.ceil(Math.log2(Math.max(columns, rows))))
      );
      const settings = new Jolt.HeightFieldShapeSettings();
      // The object box is centered on the body. Rows are flipped: they go
      // along -Z before the quarter turn putting heights along Z.
      settings.mOffset.Set(-width / 2, 0, -height / 2);
      // Samples are not scaled along Y: Jolt changes heights in place with
      // heights already scaled.
      settings.mScale.Set(width / (columns - 1), 1, height / (rows - 1));
      settings.mSampleCount = sampleCount;
      settings.mBlockSize = 4;
      // Heights can be changed in place on the whole depth of the box.
      settings.mMinHeightValue = -depth / 2;
      settings.mMaxHeightValue = depth / 2;
      settings.mHeightSamples.resize(sampleCount * sampleCount);
      this._copyHeightsToSamples(
        heightField,
        depth,
        new Float32Array(
          Jolt.HEAPF32.buffer,
          Jolt.getPointer(settings.mHeightSamples.data()),
          sampleCount * sampleCount
        ),
        0,
        0,
        sampleCount,
        sampleCount
      );
      return settings;
    }

    /**
     * Copy heights to a block of samples of a Jolt height field, whose rows
     * are flipped (see `_createHeightFieldShapeSettings`).
     */
    private _copyHeightsToSamples(
      heightField: gdjs.SurfaceHeightField,
      depth: float,
      samples: Float32Array,
      firstColumn: integer,
      firstSampleRow: integer,
      sizeX: integer,
      sizeY: integer
    ): void {
      const { columns, rows, heights } = heightField;
      const noCollision =
        Jolt.HeightFieldShapeConstantValues.prototype.cNoCollisionValue;
      for (let y = 0; y < sizeY; y++) {
        const row = rows - 1 - (firstSampleRow + y);
        for (let x = 0; x < sizeX; x++) {
          const column = firstColumn + x;
          const height =
            row >= 0 && column < columns
              ? heights[row * columns + column]
              : NaN;
          samples[y * sizeX + x] = Number.isNaN(height)
            ? noCollision
            : (Math.min(Math.max(height, 0), 1) - 0.5) * depth;
        }
      }
    }

    private _createTrianglesShapeSettings(
      triangles: gdjs.SurfaceTriangles,
      width: float,
      height: float,
      depth: float
    ): Jolt.MeshShapeSettings {
      const { positions, indices } = triangles;
      const vertexList = new Jolt.VertexList();
      const float3 = new Jolt.Float3(0, 0, 0);
      for (let index = 0; index + 2 < positions.length; index += 3) {
        // The object box is centered on the body.
        float3.x = (positions[index] - 0.5) * width;
        float3.y = (positions[index + 1] - 0.5) * height;
        float3.z = (positions[index + 2] - 0.5) * depth;
        // The list creates a copy of the Float3.
        vertexList.push_back(float3);
      }
      const indexedTriangleList = new Jolt.IndexedTriangleList();
      const indexedTriangle = new Jolt.IndexedTriangle();
      for (let index = 0; index + 2 < indices.length; index += 3) {
        indexedTriangle.set_mIdx(0, indices[index]);
        indexedTriangle.set_mIdx(1, indices[index + 1]);
        indexedTriangle.set_mIdx(2, indices[index + 2]);
        // The list creates a copy of the IndexedTriangle.
        indexedTriangleList.push_back(indexedTriangle);
      }
      const physicsMaterialList = new Jolt.PhysicsMaterialList();
      // Parameters passed to `MeshShapeSettings` are copied.
      const settings = new Jolt.MeshShapeSettings(
        vertexList,
        indexedTriangleList,
        physicsMaterialList
      );
      Jolt.destroy(float3);
      Jolt.destroy(vertexList);
      Jolt.destroy(indexedTriangle);
      Jolt.destroy(indexedTriangleList);
      Jolt.destroy(physicsMaterialList);
      return settings;
    }

    /**
     * Change the heights of the shape where the surface changed, or ask for
     * the shape to be recreated.
     */
    private _updateShapeFromSurface(): void {
      const surface = this.owner.getSurface();
      if (surface !== this._surface) {
        this._needToRecreateShape = true;
        return;
      }
      if (!surface) {
        return;
      }
      const version = surface.getVersion();
      if (version === this._surfaceVersion) {
        return;
      }
      const changedArea = this._heightFieldShape
        ? surface.getChangedArea(this._surfaceVersion)
        : null;
      this._surfaceVersion = version;
      const heightField = changedArea ? surface.getHeightField() : null;
      if (
        !changedArea ||
        !heightField ||
        !this._updateHeightFieldShape(heightField, changedArea)
      ) {
        this._needToRecreateShape = true;
      }
    }

    /** @returns false when the shape must be recreated instead. */
    private _updateHeightFieldShape(
      heightField: gdjs.SurfaceHeightField,
      area: gdjs.SurfaceArea
    ): boolean {
      const shape = this._heightFieldShape;
      const body = this._body;
      const { columns, rows } = heightField;
      if (
        !shape ||
        !body ||
        columns !== this._heightFieldColumns ||
        rows !== this._heightFieldRows
      ) {
        return false;
      }
      // Jolt changes blocks of samples, whose rows are flipped.
      const blockSize = shape.GetBlockSize();
      const sampleCount = shape.GetSampleCount();
      const alignDown = (value: integer) =>
        Math.floor(value / blockSize) * blockSize;
      const alignUp = (value: integer) =>
        Math.min(Math.ceil(value / blockSize) * blockSize, sampleCount);
      const firstColumn = alignDown(
        Math.max(0, Math.floor(area.minX * (columns - 1)))
      );
      const endColumn = alignUp(
        Math.min(columns, Math.ceil(area.maxX * (columns - 1)) + 1)
      );
      const firstSampleRow = alignDown(
        Math.max(0, rows - 1 - Math.ceil(area.maxY * (rows - 1)))
      );
      const endSampleRow = alignUp(
        Math.min(rows, rows - Math.floor(area.minY * (rows - 1)))
      );
      const sizeX = endColumn - firstColumn;
      const sizeY = endSampleRow - firstSampleRow;
      if (sizeX <= 0 || sizeY <= 0) {
        return true;
      }
      if (!this._changedHeightSamples) {
        this._changedHeightSamples = new Jolt.ArrayFloat();
      }
      const changedHeightSamples = this._changedHeightSamples;
      changedHeightSamples.resize(sizeX * sizeY);
      this._copyHeightsToSamples(
        heightField,
        this._heightFieldDepth,
        new Float32Array(
          Jolt.HEAPF32.buffer,
          Jolt.getPointer(changedHeightSamples.data()),
          sizeX * sizeY
        ),
        firstColumn,
        firstSampleRow,
        sizeX,
        sizeY
      );
      shape.SetHeights(
        firstColumn,
        firstSampleRow,
        sizeX,
        sizeY,
        changedHeightSamples.data(),
        sizeX,
        this._sharedData.jolt.GetTempAllocator()
      );
      this._sharedData.bodyInterface.NotifyShapeChanged(
        body.GetID(),
        this.getVec3(0, 0, 0),
        false,
        Jolt.EActivation_DontActivate
      );
      this._wakeUpBodiesOnSurfaceArea(
        area,
        Math.max(1 / (columns - 1), 1 / (rows - 1))
      );
      return true;
    }

    /** Bodies sleeping on a changed part of the surface would float or sink. */
    private _wakeUpBodiesOnSurfaceArea(
      area: gdjs.SurfaceArea,
      margin: float
    ): void {
      const { owner3D } = this;
      const { worldInvScale } = this._sharedData;
      const quaternion = owner3D.get3DRendererObject().quaternion;
      const corner = new THREE.Vector3();
      const box = new THREE.Box3();
      for (const x of [area.minX - margin, area.maxX + margin]) {
        for (const y of [area.minY - margin, area.maxY + margin]) {
          for (const z of [0, 1]) {
            corner
              .set(
                (x - 0.5) * owner3D.getWidth(),
                (y - 0.5) * owner3D.getHeight(),
                (z - 0.5) * owner3D.getDepth()
              )
              .applyQuaternion(quaternion);
            box.expandByPoint(corner);
          }
        }
      }
      box.expandByScalar(1);
      const min = new Jolt.Vec3(
        (owner3D.getCenterXInScene() + box.min.x) * worldInvScale,
        (owner3D.getCenterYInScene() + box.min.y) * worldInvScale,
        (owner3D.getCenterZInScene() + box.min.z) * worldInvScale
      );
      const max = new Jolt.Vec3(
        (owner3D.getCenterXInScene() + box.max.x) * worldInvScale,
        (owner3D.getCenterYInScene() + box.max.y) * worldInvScale,
        (owner3D.getCenterZInScene() + box.max.z) * worldInvScale
      );
      const aaBox = new Jolt.AABox(min, max);
      const broadPhaseLayerFilter = new Jolt.BroadPhaseLayerFilter();
      const objectLayerFilter = new Jolt.ObjectLayerFilter();
      this._sharedData.bodyInterface.ActivateBodiesInAABox(
        aaBox,
        broadPhaseLayerFilter,
        objectLayerFilter
      );
      Jolt.destroy(min);
      Jolt.destroy(max);
      Jolt.destroy(aaBox);
      Jolt.destroy(broadPhaseLayerFilter);
      Jolt.destroy(objectLayerFilter);
    }

    private _getResolvedMeshColliderType(): string {
      if (this.meshColliderType === 'Auto') {
        return this.bodyType === 'Static' ? 'Triangle Mesh' : 'Convex Hull';
      }
      if (
        this.meshColliderType === 'Triangle Mesh' &&
        this.bodyType !== 'Static'
      ) {
        if (!this._meshColliderWarningShown) {
          console.warn(
            'Physics3D: Triangle Mesh colliders require Static bodies in Jolt. Falling back to Convex Hull.'
          );
          this._meshColliderWarningShown = true;
        }
        return 'Convex Hull';
      }
      return this.meshColliderType;
    }

    private _appendConvexHullSettings(
      vertices: number[],
      meshes: Array<Jolt.ShapeSettings>
    ): void {
      if (meshes.length >= this.meshColliderMaxHulls) return;
      const uniqueVertices: number[] = [];
      const seenVertices = new Set<string>();
      for (let index = 0; index < vertices.length; index += 3) {
        const x = vertices[index];
        const y = vertices[index + 1];
        const z = vertices[index + 2];
        const key = `${x.toFixed(5)},${y.toFixed(5)},${z.toFixed(5)}`;
        if (seenVertices.has(key)) continue;
        seenVertices.add(key);
        uniqueVertices.push(x, y, z);
      }
      const vertexCount = uniqueVertices.length / 3;
      if (vertexCount < 4) return;
      const targetCount = Math.min(
        this.meshColliderMaxVertices,
        vertexCount,
        Math.max(4, Math.floor(vertexCount * this.meshColliderSimplifyRatio))
      );
      const points = new Jolt.ArrayVec3();
      for (let index = 0; index < targetCount; index++) {
        const sourceIndex = Math.floor((index * vertexCount) / targetCount);
        const point = new Jolt.Vec3(
          uniqueVertices[sourceIndex * 3],
          uniqueVertices[sourceIndex * 3 + 1],
          uniqueVertices[sourceIndex * 3 + 2]
        );
        points.push_back(point);
        Jolt.destroy(point);
      }
      const shapeSettings = new Jolt.ConvexHullShapeSettings();
      shapeSettings.mPoints = points;
      shapeSettings.mDensity = this.density;
      meshes.push(shapeSettings);
      Jolt.destroy(points);
    }

    private _appendDecomposedConvexHullSettings(
      triangleVertices: number[],
      meshes: Array<Jolt.ShapeSettings>
    ): void {
      const triangleCount = Math.floor(triangleVertices.length / 9);
      const availableHulls = this.meshColliderMaxHulls - meshes.length;
      if (triangleCount === 0 || availableHulls <= 0) return;

      const bounds = [
        [Infinity, -Infinity],
        [Infinity, -Infinity],
        [Infinity, -Infinity],
      ];
      for (let index = 0; index < triangleVertices.length; index += 3) {
        for (let axis = 0; axis < 3; axis++) {
          const value = triangleVertices[index + axis];
          bounds[axis][0] = Math.min(bounds[axis][0], value);
          bounds[axis][1] = Math.max(bounds[axis][1], value);
        }
      }
      const axis = [0, 1, 2].reduce((longestAxis, candidateAxis) =>
        bounds[candidateAxis][1] - bounds[candidateAxis][0] >
        bounds[longestAxis][1] - bounds[longestAxis][0]
          ? candidateAxis
          : longestAxis
      );
      const axisRange = bounds[axis][1] - bounds[axis][0];
      const targetHullCount = Math.min(
        availableHulls,
        Math.max(1, Math.ceil(Math.sqrt(triangleCount)))
      );
      const hullVertices = Array.from(
        { length: targetHullCount },
        () => [] as number[]
      );
      for (
        let triangleIndex = 0;
        triangleIndex < triangleCount;
        triangleIndex++
      ) {
        const firstVertex = triangleIndex * 9;
        const center =
          (triangleVertices[firstVertex + axis] +
            triangleVertices[firstVertex + 3 + axis] +
            triangleVertices[firstVertex + 6 + axis]) /
          3;
        const hullIndex =
          axisRange > 0
            ? Math.min(
                targetHullCount - 1,
                Math.floor(
                  ((center - bounds[axis][0]) / axisRange) * targetHullCount
                )
              )
            : 0;
        for (let vertexIndex = 0; vertexIndex < 9; vertexIndex++) {
          hullVertices[hullIndex].push(
            triangleVertices[firstVertex + vertexIndex]
          );
        }
      }
      for (const vertices of hullVertices) {
        this._appendConvexHullSettings(vertices, meshes);
      }
    }

    private getMeshShapeSettings(
      model3DRuntimeObject: gdjs.Model3DRuntimeObject,
      width: float,
      height: float,
      depth: float,
      meshes: Array<Jolt.ShapeSettings>
    ): void {
      const originalModel = this.owner
        .getInstanceContainer()
        .getGame()
        .getModel3DManager()
        .getModel(
          this.meshShapeResourceName ||
            model3DRuntimeObject._modelResourceName ||
            ''
        );
      if (!originalModel?.scene) return;

      const modelInCube = new THREE.Group();
      modelInCube.rotation.order = 'ZYX';
      const root = THREE_ADDONS.SkeletonUtils.clone(originalModel.scene);
      modelInCube.add(root);

      const data = model3DRuntimeObject._data.content;
      model3DRuntimeObject._renderer.stretchModelIntoUnitaryCube(
        modelInCube,
        data.rotationX,
        data.rotationY,
        data.rotationZ
      );

      const threeObject = new THREE.Group();
      threeObject.rotation.order = 'ZYX';
      threeObject.add(modelInCube);
      const object = this.owner3D;
      threeObject.scale.set(
        object.isFlippedX() ? -width : width,
        object.isFlippedY() ? -height : height,
        object.isFlippedZ() ? -depth : depth
      );
      threeObject.updateMatrixWorld();

      const colliderType = this._getResolvedMeshColliderType();
      const vector3 = new THREE.Vector3();
      const float3 = new Jolt.Float3(0, 0, 0);
      const vertexList = new Jolt.VertexList();
      const indexedTriangle = new Jolt.IndexedTriangle();
      const indexedTriangleList = new Jolt.IndexedTriangleList();
      const physicsMaterialList = new Jolt.PhysicsMaterialList();
      const triangleList = new Jolt.TriangleList();
      const a = new Jolt.Vec3();
      const b = new Jolt.Vec3();
      const c = new Jolt.Vec3();
      const combinedHullVertices: number[] = [];

      threeObject.traverse((object3d) => {
        const mesh = object3d as THREE.Mesh;
        if (!mesh.isMesh) return;
        const positionAttribute = mesh.geometry.getAttribute('position');
        if (!positionAttribute || positionAttribute.count < 3) return;

        if (colliderType !== 'Triangle Mesh') {
          if (colliderType === 'Convex Hull') {
            for (let index = 0; index < positionAttribute.count; index++) {
              vector3.fromBufferAttribute(positionAttribute, index);
              object3d.localToWorld(vector3);
              combinedHullVertices.push(vector3.x, vector3.y, vector3.z);
            }
          } else {
            const triangleVertices: number[] = [];
            const index = mesh.geometry.getIndex();
            const vertexCount = index ? index.count : positionAttribute.count;
            for (
              let vertexIndex = 0;
              vertexIndex + 2 < vertexCount;
              vertexIndex += 3
            ) {
              for (
                let triangleVertex = 0;
                triangleVertex < 3;
                triangleVertex++
              ) {
                const sourceIndex = index
                  ? index.getX(vertexIndex + triangleVertex)
                  : vertexIndex + triangleVertex;
                vector3.fromBufferAttribute(positionAttribute, sourceIndex);
                object3d.localToWorld(vector3);
                triangleVertices.push(vector3.x, vector3.y, vector3.z);
              }
            }
            this._appendDecomposedConvexHullSettings(triangleVertices, meshes);
          }
          return;
        }

        object3d.getWorldScale(vector3);
        const shouldTrianglesBeFlipped = vector3.x * vector3.y * vector3.z < 0;
        const index = mesh.geometry.getIndex();
        if (index) {
          vertexList.clear();
          for (let i = 0; i < positionAttribute.count; i++) {
            vector3.fromBufferAttribute(positionAttribute, i);
            object3d.localToWorld(vector3);
            float3.x = vector3.x;
            float3.y = vector3.y;
            float3.z = vector3.z;
            vertexList.push_back(float3);
          }
          indexedTriangleList.clear();
          for (let i = 0; i + 2 < index.count; i += 3) {
            indexedTriangle.set_mIdx(
              0,
              index.getX(shouldTrianglesBeFlipped ? i + 1 : i)
            );
            indexedTriangle.set_mIdx(
              1,
              index.getX(shouldTrianglesBeFlipped ? i : i + 1)
            );
            indexedTriangle.set_mIdx(2, index.getX(i + 2));
            indexedTriangleList.push_back(indexedTriangle);
          }
          meshes.push(
            new Jolt.MeshShapeSettings(
              vertexList,
              indexedTriangleList,
              physicsMaterialList
            )
          );
        } else {
          triangleList.clear();
          for (let i = 0; i + 2 < positionAttribute.count; i += 3) {
            vector3.fromBufferAttribute(positionAttribute, i);
            object3d.localToWorld(vector3);
            a.Set(vector3.x, vector3.y, vector3.z);
            vector3.fromBufferAttribute(positionAttribute, i + 1);
            object3d.localToWorld(vector3);
            b.Set(vector3.x, vector3.y, vector3.z);
            vector3.fromBufferAttribute(positionAttribute, i + 2);
            object3d.localToWorld(vector3);
            c.Set(vector3.x, vector3.y, vector3.z);
            const triangle = new Jolt.Triangle(
              shouldTrianglesBeFlipped ? b : a,
              shouldTrianglesBeFlipped ? a : b,
              c
            );
            triangleList.push_back(triangle);
            Jolt.destroy(triangle);
          }
          meshes.push(new Jolt.MeshShapeSettings(triangleList));
        }
      });

      if (colliderType === 'Convex Hull') {
        this._appendConvexHullSettings(combinedHullVertices, meshes);
      }
      Jolt.destroy(float3);
      Jolt.destroy(vertexList);
      Jolt.destroy(indexedTriangle);
      Jolt.destroy(indexedTriangleList);
      Jolt.destroy(physicsMaterialList);
      Jolt.destroy(triangleList);
      Jolt.destroy(a);
      Jolt.destroy(b);
      Jolt.destroy(c);
    }

    private _getShapeOrientationQuat(): Jolt.Quat {
      if (this.shapeOrientation === 'X') {
        // Top on X axis.
        return this.getQuat(0, 0, Math.sqrt(2) / 2, -Math.sqrt(2) / 2);
      } else if (this.shapeOrientation === 'Y') {
        // Top on Y axis.
        return this.getQuat(0, 0, 0, 1);
      } else {
        // Top on Z axis.
        return this.getQuat(Math.sqrt(2) / 2, 0, 0, Math.sqrt(2) / 2);
      }
    }

    private _recreateShape(): void {
      this.bodyUpdater.recreateShape();
      if (this._surface) {
        this._wakeUpBodiesOnSurfaceArea(
          { minX: 0, minY: 0, maxX: 1, maxY: 1 },
          0
        );
      }

      this._objectOldWidth = this.owner3D.getWidth();
      this._objectOldHeight = this.owner3D.getHeight();
      this._objectOldDepth = this.owner3D.getDepth();
    }

    getShapeScale(): float {
      return this.shapeScale;
    }

    setMeshColliderTypeFromAction(meshColliderType: string): void {
      if (this._shape !== 'Mesh') return;
      this.setMeshColliderType(meshColliderType);
    }

    setMeshColliderType(meshColliderType: string): void {
      if (
        meshColliderType !== 'Auto' &&
        meshColliderType !== 'Triangle Mesh' &&
        meshColliderType !== 'Convex Hull' &&
        meshColliderType !== 'Convex Decomposition'
      ) {
        return;
      }
      if (this.meshColliderType === meshColliderType) return;
      this.meshColliderType = meshColliderType;
      this._meshColliderWarningShown = false;
      this._needToRecreateShape = true;
    }

    setMeshColliderSimplifyRatio(ratio: float): void {
      const normalizedRatio = Math.max(0.05, Math.min(1, ratio));
      if (this.meshColliderSimplifyRatio === normalizedRatio) return;
      this.meshColliderSimplifyRatio = normalizedRatio;
      this._needToRecreateShape = true;
    }

    setMeshColliderMaxVertices(maxVertices: integer): void {
      const normalizedMaxVertices = Math.max(8, Math.min(64, maxVertices));
      if (this.meshColliderMaxVertices === normalizedMaxVertices) return;
      this.meshColliderMaxVertices = normalizedMaxVertices;
      this._needToRecreateShape = true;
    }

    setMeshColliderMaxHulls(maxHulls: integer): void {
      const normalizedMaxHulls = Math.max(1, Math.min(32, maxHulls));
      if (this.meshColliderMaxHulls === normalizedMaxHulls) return;
      this.meshColliderMaxHulls = normalizedMaxHulls;
      this._needToRecreateShape = true;
    }

    getColliderShape(): string {
      return this._shape;
    }

    setColliderShape(shape: string): void {
      const allowedShapes = [
        'Auto',
        'Box',
        'Sphere',
        'Capsule',
        'Cylinder',
        'Mesh',
      ];
      if (!allowedShapes.includes(shape)) return;
      const resolvedShape =
        shape === 'Auto' ? (isModel3D(this.owner) ? 'Mesh' : 'Box') : shape;
      if (this._shape === resolvedShape) return;
      this._shape = resolvedShape;
      this._needToRecreateShape = true;
    }

    rebuildCollider(): void {
      this._needToRecreateShape = true;
    }

    setShapeScale(shapeScale: float): void {
      if (shapeScale !== this.shapeScale && shapeScale > 0) {
        this.shapeScale = shapeScale;
        this._needToRecreateShape = true;
      }
    }

    getBody(): Jolt.Body {
      if (this._body === null) {
        this._createBody();
      }
      this._sharedData.flushPendingBodyAdditions();
      return this._body!;
    }

    _createBody(): boolean {
      this._needToRecreateBody = false;
      this._needToRecreateShape = false;

      if (!this.activated() || this._destroyedDuringFrameLogic) return false;

      this._body = this.bodyUpdater.createAndAddBody();
      if (!this._body) {
        // It can only happen when the character behavior is destroyed.
        return false;
      }
      this._body.gdjsAssociatedBehavior = this;
      this._sharedData.registerBody(this, this._body);

      this._objectOldWidth = this.owner3D.getWidth();
      this._objectOldHeight = this.owner3D.getHeight();
      this._objectOldDepth = this.owner3D.getDepth();
      return true;
    }

    /**
     * @returns The body layer id according to the behavior configuration.
     */
    getBodyLayer(): number {
      return Jolt.ObjectLayerPairFilterMask.prototype.sGetObjectLayer(
        this.getLayersAccordingToBodyType(),
        this.getMasksAccordingToBodyType()
      );
    }

    private getLayersAccordingToBodyType(): integer {
      // Make sure objects don't register in the wrong layer group.
      return this.isStatic()
        ? this.layers & gdjs.Physics3DSharedData.staticLayersMask
        : this.layers & gdjs.Physics3DSharedData.dynamicLayersMask;
    }

    private getMasksAccordingToBodyType(): integer {
      // Static objects accept all collisions as it's the mask of dynamic objects that matters.
      return this.isStatic()
        ? gdjs.Physics3DSharedData.allLayersMask
        : this.masks;
    }

    override doStepPreEvents(instanceContainer: gdjs.RuntimeInstanceContainer) {
      // Step the world if not done this frame yet.
      // Don't step at the first frame to allow events to handle overlapping objects.
      if (
        !this._sharedData.stepped &&
        !instanceContainer.getScene().getTimeManager().isFirstFrame()
      ) {
        this._sharedData.step(
          instanceContainer.getScene().getTimeManager().getElapsedTime() /
            1000.0
        );
      }
    }

    override doStepPostEvents(
      instanceContainer: gdjs.RuntimeInstanceContainer
    ) {
      // Reset world step to update next frame
      this._sharedData.stepped = false;
    }

    onObjectHotReloaded() {
      this.updateBodyFromObject();
    }

    recreateBody(previousBodyData?: {
      linearVelocityX: float;
      linearVelocityY: float;
      linearVelocityZ: float;
      angularVelocityX: float;
      angularVelocityY: float;
      angularVelocityZ: float;
    }) {
      const bodyInterface = this._sharedData.bodyInterface;
      const linearVelocityX = previousBodyData
        ? previousBodyData.linearVelocityX
        : this._body
          ? this._body.GetLinearVelocity().GetX()
          : 0;
      const linearVelocityY = previousBodyData
        ? previousBodyData.linearVelocityY
        : this._body
          ? this._body.GetLinearVelocity().GetY()
          : 0;
      const linearVelocityZ = previousBodyData
        ? previousBodyData.linearVelocityZ
        : this._body
          ? this._body.GetLinearVelocity().GetZ()
          : 0;
      const angularVelocityX = previousBodyData
        ? previousBodyData.angularVelocityX
        : this._body
          ? this._body.GetAngularVelocity().GetX()
          : 0;
      const angularVelocityY = previousBodyData
        ? previousBodyData.angularVelocityY
        : this._body
          ? this._body.GetAngularVelocity().GetY()
          : 0;
      const angularVelocityZ = previousBodyData
        ? previousBodyData.angularVelocityZ
        : this._body
          ? this._body.GetAngularVelocity().GetZ()
          : 0;

      if (this._body) {
        this.bodyUpdater.destroyBody();
        this._contactsEndedThisFrame.length = 0;
        this._contactsStartedThisFrame.length = 0;
        this._currentContacts.length = 0;
      }

      this._createBody();
      if (!this._body) {
        return;
      }

      const bodyID = this._body.GetID();
      bodyInterface.SetLinearVelocity(
        bodyID,
        this.getVec3(linearVelocityX, linearVelocityY, linearVelocityZ)
      );
      bodyInterface.SetAngularVelocity(
        bodyID,
        this.getVec3(angularVelocityX, angularVelocityY, angularVelocityZ)
      );
    }

    updateObjectFromBody() {
      this.bodyUpdater.updateObjectFromBody();

      // Update cached transform.
      this._objectOldX = this.owner3D.getX();
      this._objectOldY = this.owner3D.getY();
      this._objectOldZ = this.owner3D.getZ();
      this._objectOldRotationX = this.owner3D.getRotationX();
      this._objectOldRotationY = this.owner3D.getRotationY();
      this._objectOldRotationZ = this.owner3D.getAngle();
    }

    updateBodyFromObject(timeDelta: float = 0) {
      if (this._body === null) {
        if (!this._createBody()) return;
      }

      if (this._needToRecreateBody) {
        this.recreateBody();
      }

      this._updateShapeFromSurface();

      // The object size has changed, recreate the shape.
      // The width has changed and there is no custom dimension A (box: width, circle: radius, edge: length) or
      // The height has changed, the shape is not an edge (edges doesn't have height),
      // it isn't a box with custom height or a circle with custom radius
      if (
        this._needToRecreateShape ||
        ((this._surface || !this.hasCustomShapeDimension()) &&
          (this._objectOldWidth !== this.owner3D.getWidth() ||
            this._objectOldHeight !== this.owner3D.getHeight() ||
            this._objectOldDepth !== this.owner3D.getDepth()))
      ) {
        this._needToRecreateShape = false;
        this._recreateShape();
      }

      this.bodyUpdater.updateBodyFromObject(timeDelta);
    }

    hasCustomShapeDimension() {
      return (
        this.shapeDimensionA > 0 ||
        this.shapeDimensionB > 0 ||
        this.shapeDimensionC > 0
      );
    }

    _getPhysicsPosition(result: Jolt.RVec3): Jolt.RVec3 {
      result.Set(
        this.owner3D.getCenterXInScene() * this._sharedData.worldInvScale,
        this.owner3D.getCenterYInScene() * this._sharedData.worldInvScale,
        this.owner3D.getCenterZInScene() * this._sharedData.worldInvScale
      );
      return result;
    }

    _getPhysicsRotation(result: Jolt.Quat): Jolt.Quat {
      const threeObject = this.owner3D.get3DRendererObject();
      result.Set(
        threeObject.quaternion.x,
        threeObject.quaternion.y,
        threeObject.quaternion.z,
        threeObject.quaternion.w
      );
      return result;
    }

    _moveObjectToPhysicsPosition(physicsPosition: Jolt.RVec3): void {
      this.owner3D.setCenterXInScene(
        physicsPosition.GetX() * this._sharedData.worldScale
      );
      this.owner3D.setCenterYInScene(
        physicsPosition.GetY() * this._sharedData.worldScale
      );
      this.owner3D.setCenterZInScene(
        physicsPosition.GetZ() * this._sharedData.worldScale
      );
    }

    _moveObjectToPhysicsRotation(physicsRotation: Jolt.Quat): void {
      const threeObject = this.owner3D.get3DRendererObject();
      threeObject.quaternion.x = physicsRotation.GetX();
      threeObject.quaternion.y = physicsRotation.GetY();
      threeObject.quaternion.z = physicsRotation.GetZ();
      threeObject.quaternion.w = physicsRotation.GetW();
      // TODO Avoid this instantiation
      const euler = new THREE.Euler(0, 0, 0, 'ZYX');
      euler.setFromQuaternion(threeObject.quaternion);
      this.owner3D.setRotationX(gdjs.toDegrees(euler.x));
      this.owner3D.setRotationY(gdjs.toDegrees(euler.y));
      this.owner3D.setAngle(gdjs.toDegrees(euler.z));
    }

    getWorldScale(): float {
      return this._sharedData.worldScale;
    }

    getGravityX(): float {
      return this._sharedData.gravityX;
    }

    getGravityY(): float {
      return this._sharedData.gravityY;
    }

    getGravityZ(): float {
      return this._sharedData.gravityZ;
    }

    setGravityX(gravityX: float): void {
      if (this._sharedData.gravityX === gravityX) {
        return;
      }

      this._sharedData.gravityX = gravityX;
      this._sharedData.physicsSystem.SetGravity(
        this.getVec3(
          this._sharedData.gravityX,
          this._sharedData.gravityY,
          this._sharedData.gravityZ
        )
      );
    }

    setGravityY(gravityY: float): void {
      if (this._sharedData.gravityY === gravityY) {
        return;
      }

      this._sharedData.gravityY = gravityY;
      this._sharedData.physicsSystem.SetGravity(
        this.getVec3(
          this._sharedData.gravityX,
          this._sharedData.gravityY,
          this._sharedData.gravityZ
        )
      );
    }

    setGravityZ(gravityZ: float): void {
      if (this._sharedData.gravityZ === gravityZ) {
        return;
      }

      this._sharedData.gravityZ = gravityZ;
      this._sharedData.physicsSystem.SetGravity(
        this.getVec3(
          this._sharedData.gravityX,
          this._sharedData.gravityY,
          this._sharedData.gravityZ
        )
      );
    }

    isDynamic(): boolean {
      return this.bodyType === 'Dynamic';
    }

    isStatic(): boolean {
      return this.bodyType === 'Static';
    }

    isKinematic(): boolean {
      return this.bodyType === 'Kinematic';
    }

    /**
     * Change the type of the body: "Static", "Dynamic" or "Kinematic".
     *
     * The body is created again right away, keeping its velocities, so that
     * the next actions (like applying an impulse) act on the new body.
     *
     * Static bodies are in the layers 1 to 4, dynamic and kinematic bodies in
     * the layers 5 to 8: with the default layers (1 and 5), the body collides
     * with the same objects after the change.
     *
     * Nothing is changed while another behavior handles the body (an activated
     * 3D character or 3D car). Non-static mesh triangle colliders fall back to a convex hull.
     */
    setBodyType(bodyType: string): void {
      if (
        bodyType !== 'Static' &&
        bodyType !== 'Dynamic' &&
        bodyType !== 'Kinematic'
      ) {
        return;
      }
      if (this.bodyType === bodyType) {
        return;
      }
      if (
        this._bodyHandlingBehaviors.some((behavior) => behavior.activated())
      ) {
        return;
      }
      this.bodyType = bodyType;
      const renderer = (this.owner as gdjs.RuntimeObject3D).getRenderer();
      renderer.refreshInstanceBatchEligibility();
      if (this._body) {
        this.recreateBody();
      }
    }

    /**
     * Declare a behavior that handles the body itself while it's activated,
     * like {@link gdjs.PhysicsCharacter3DRuntimeBehavior}: the body type can't
     * be changed while one of them is activated.
     */
    _registerBodyHandlingBehavior(behavior: gdjs.RuntimeBehavior): void {
      this._bodyHandlingBehaviors.push(behavior);
    }

    /**
     * Called when a behavior handling the body is activated: the body type may
     * have been changed while no behavior was handling the body.
     */
    _restoreInitialBodyType(): void {
      this.bodyType = this._initialBodyType;
    }

    isBullet(): boolean {
      return this.bullet;
    }

    setBullet(enable: boolean): void {
      if (this.bullet === enable) {
        return;
      }
      this.bullet = enable;

      if (this._body === null) {
        if (!this._createBody()) return;
      }
      const body = this._body!;

      this._sharedData.bodyInterface.SetMotionQuality(
        body.GetID(),
        this.bullet
          ? Jolt.EMotionQuality_LinearCast
          : Jolt.EMotionQuality_Discrete
      );
    }

    hasFixedRotation(): boolean {
      return this.fixedRotation;
    }

    setFixedRotation(enable: boolean): void {
      if (this.fixedRotation === enable) {
        return;
      }
      this.fixedRotation = enable;
      this._needToRecreateBody = true;
    }

    getDensity() {
      return this.density;
    }

    setDensity(density: float): void {
      // Jolt requires a positive density to compute valid mass properties.
      if (density < 0.0001) {
        density = 0.0001;
      }
      if (this.density === density) {
        return;
      }
      this.density = density;
      this._needToRecreateShape = true;
    }

    getMassOverride(): float {
      return this.massOverride;
    }

    setMassOverride(mass: float): void {
      if (this.massOverride === mass) {
        return;
      }
      this.massOverride = mass;
      this._needToRecreateBody = true;
    }

    getShapeOffsetX(): float {
      return this.shapeOffsetX;
    }

    setShapeOffsetX(shapeOffsetX: float): void {
      this.shapeOffsetX = shapeOffsetX;
      this._needToRecreateShape = true;
    }

    getShapeOffsetY(): float {
      return this.shapeOffsetY;
    }

    setShapeOffsetY(shapeOffsetY: float): void {
      this.shapeOffsetY = shapeOffsetY;
      this._needToRecreateShape = true;
    }

    getShapeOffsetZ(): float {
      return this.shapeOffsetZ;
    }

    setShapeOffsetZ(shapeOffsetZ: float): void {
      this.shapeOffsetZ = shapeOffsetZ;
      this._needToRecreateShape = true;
    }

    getFriction(): float {
      return this.friction;
    }

    setFriction(friction: float): void {
      // Non-negative values only
      if (friction < 0) {
        friction = 0;
      }
      if (this.friction === friction) {
        return;
      }
      this.friction = friction;

      if (this._body === null) {
        if (!this._createBody()) return;
      }
      const body = this._body!;

      this._sharedData.bodyInterface.SetFriction(body.GetID(), friction);
    }

    getRestitution(): float {
      return this.restitution;
    }

    setRestitution(restitution: float): void {
      // Non-negative values only
      if (restitution < 0) {
        restitution = 0;
      }
      if (this.restitution === restitution) {
        return;
      }
      this.restitution = restitution;

      if (this._body === null) {
        if (!this._createBody()) return;
      }
      const body = this._body!;

      this._sharedData.bodyInterface.SetRestitution(body.GetID(), restitution);
    }

    getLinearDamping(): float {
      return this.linearDamping;
    }

    setLinearDamping(linearDamping: float): void {
      // Non-negative values only
      if (linearDamping < 0) {
        linearDamping = 0;
      }
      if (this.linearDamping === linearDamping) {
        return;
      }
      this.linearDamping = linearDamping;

      if (this._body === null) {
        if (!this._createBody()) return;
      }
      const body = this._body!;

      body.GetMotionProperties().SetLinearDamping(linearDamping);
    }

    getAngularDamping(): float {
      return this.angularDamping;
    }

    setAngularDamping(angularDamping: float): void {
      // Non-negative values only
      if (angularDamping < 0) {
        angularDamping = 0;
      }
      if (this.angularDamping === angularDamping) {
        return;
      }
      this.angularDamping = angularDamping;

      if (this._body === null) {
        if (!this._createBody()) return;
      }
      const body = this._body!;

      body.GetMotionProperties().SetAngularDamping(angularDamping);
    }

    getGravityScale(): float {
      return this.gravityScale;
    }

    setGravityScale(gravityScale: float): void {
      if (this.gravityScale === gravityScale) {
        return;
      }
      this.gravityScale = gravityScale;

      if (this._body === null) {
        if (!this._createBody()) return;
      }
      const body = this._body!;

      body.GetMotionProperties().SetGravityFactor(gravityScale);
    }

    layerEnabled(layer: integer): boolean {
      // Layer must be an integer
      layer = Math.floor(layer);
      if (layer < 1 || layer > 8) {
        return false;
      }
      return !!(this.layers & (1 << (layer - 1)));
    }

    enableLayer(layer: integer, enable: boolean): void {
      // Layer must be an integer
      layer = Math.floor(layer);
      if (layer < 1 || layer > 8) {
        return;
      }

      if (enable) {
        this.layers |= 1 << (layer - 1);
      } else {
        this.layers &= ~(1 << (layer - 1));
      }

      this._needToRecreateBody = true;
    }

    maskEnabled(mask: integer): boolean {
      // Mask must be an integer
      mask = Math.floor(mask);
      if (mask < 1 || mask > 16) {
        return false;
      }
      return !!(this.masks & (1 << (mask - 1)));
    }

    enableMask(mask: integer, enable: boolean): void {
      // Mask must be an integer
      mask = Math.floor(mask);
      if (mask < 1 || mask > 16) {
        return;
      }

      if (enable) {
        this.masks |= 1 << (mask - 1);
      } else {
        this.masks &= ~(1 << (mask - 1));
      }

      this._needToRecreateBody = true;
    }

    getLinearVelocityX(): float {
      if (this._body === null) {
        if (!this._createBody()) return 0;
      }
      const body = this._body!;

      return body.GetLinearVelocity().GetX() * this._sharedData.worldScale;
    }

    setLinearVelocityX(linearVelocityX: float): void {
      if (this._body === null) {
        if (!this._createBody()) return;
      }
      const body = this._body!;

      this._sharedData.bodyInterface.SetLinearVelocity(
        body.GetID(),
        this.getVec3(
          linearVelocityX * this._sharedData.worldInvScale,
          body.GetLinearVelocity().GetY(),
          body.GetLinearVelocity().GetZ()
        )
      );
    }

    getLinearVelocityY(): float {
      if (this._body === null) {
        if (!this._createBody()) return 0;
      }
      const body = this._body!;

      return body.GetLinearVelocity().GetY() * this._sharedData.worldScale;
    }

    setLinearVelocityY(linearVelocityY: float): void {
      if (this._body === null) {
        if (!this._createBody()) return;
      }
      const body = this._body!;

      this._sharedData.bodyInterface.SetLinearVelocity(
        body.GetID(),
        this.getVec3(
          body.GetLinearVelocity().GetX(),
          linearVelocityY * this._sharedData.worldInvScale,
          body.GetLinearVelocity().GetZ()
        )
      );
    }

    getLinearVelocityZ(): float {
      if (this._body === null) {
        if (!this._createBody()) return 0;
      }
      const body = this._body!;

      return body.GetLinearVelocity().GetZ() * this._sharedData.worldScale;
    }

    setLinearVelocityZ(linearVelocityZ: float): void {
      if (this._body === null) {
        if (!this._createBody()) return;
      }
      const body = this._body!;

      this._sharedData.bodyInterface.SetLinearVelocity(
        body.GetID(),
        this.getVec3(
          body.GetLinearVelocity().GetX(),
          body.GetLinearVelocity().GetY(),
          linearVelocityZ * this._sharedData.worldInvScale
        )
      );
    }

    getLinearVelocityLength(): float {
      if (this._body === null) {
        if (!this._createBody()) return 0;
      }
      const body = this._body!;

      return body.GetLinearVelocity().Length() * this._sharedData.worldScale;
    }

    getAngularVelocityX(): float {
      if (this._body === null) {
        if (!this._createBody()) return 0;
      }
      const body = this._body!;

      return gdjs.toDegrees(body.GetAngularVelocity().GetX());
    }

    setAngularVelocityX(angularVelocityX: float): void {
      if (this._body === null) {
        if (!this._createBody()) return;
      }
      const body = this._body!;

      this._sharedData.bodyInterface.SetAngularVelocity(
        body.GetID(),
        this.getVec3(
          gdjs.toRad(angularVelocityX),
          body.GetAngularVelocity().GetY(),
          body.GetAngularVelocity().GetZ()
        )
      );
    }

    getAngularVelocityY(): float {
      if (this._body === null) {
        if (!this._createBody()) return 0;
      }
      const body = this._body!;

      return gdjs.toDegrees(body.GetAngularVelocity().GetY());
    }

    setAngularVelocityY(angularVelocityY: float): void {
      if (this._body === null) {
        if (!this._createBody()) return;
      }
      const body = this._body!;

      this._sharedData.bodyInterface.SetAngularVelocity(
        body.GetID(),
        this.getVec3(
          body.GetAngularVelocity().GetX(),
          gdjs.toRad(angularVelocityY),
          body.GetAngularVelocity().GetZ()
        )
      );
    }

    getAngularVelocityZ(): float {
      if (this._body === null) {
        if (!this._createBody()) return 0;
      }
      const body = this._body!;

      return gdjs.toDegrees(body.GetAngularVelocity().GetZ());
    }

    setAngularVelocityZ(angularVelocityZ: float): void {
      if (this._body === null) {
        if (!this._createBody()) return;
      }
      const body = this._body!;

      this._sharedData.bodyInterface.SetAngularVelocity(
        body.GetID(),
        this.getVec3(
          body.GetAngularVelocity().GetX(),
          body.GetAngularVelocity().GetY(),
          gdjs.toRad(angularVelocityZ)
        )
      );
    }

    applyForce(
      forceX: float,
      forceY: float,
      forceZ: float,
      positionX: float,
      positionY: float,
      positionZ: float
    ): void {
      if (this._body === null) {
        if (!this._createBody()) return;
      }
      const body = this._body!;

      this._sharedData.bodyInterface.AddForce(
        body.GetID(),
        this.getVec3(forceX, forceY, forceZ),
        this.getRVec3(
          positionX * this._sharedData.worldInvScale,
          positionY * this._sharedData.worldInvScale,
          positionZ * this._sharedData.worldInvScale
        ),
        Jolt.EActivation_Activate
      );
    }

    applyForceAtCenter(forceX: float, forceY: float, forceZ: float): void {
      if (this._body === null) {
        if (!this._createBody()) return;
      }
      const body = this._body!;

      this._sharedData.bodyInterface.AddForce(
        body.GetID(),
        this.getVec3(forceX, forceY, forceZ),
        Jolt.EActivation_Activate
      );
    }

    applyForceTowardPosition(
      length: float,
      towardX: float,
      towardY: float,
      towardZ: float
    ): void {
      if (this._body === null) {
        if (!this._createBody()) return;
      }
      const body = this._body!;

      const deltaX = towardX - this.owner3D.getX();
      const deltaY = towardY - this.owner3D.getY();
      const deltaZ = towardZ - this.owner3D.getZ();
      const distanceSq = deltaX * deltaX + deltaY * deltaY + deltaZ * deltaZ;
      if (distanceSq === 0) {
        return;
      }
      const ratio = length / Math.sqrt(distanceSq);

      this._sharedData.bodyInterface.AddForce(
        body.GetID(),
        this.getVec3(deltaX * ratio, deltaY * ratio, deltaZ * ratio),
        Jolt.EActivation_Activate
      );
    }

    applyImpulse(
      impulseX: float,
      impulseY: float,
      impulseZ: float,
      positionX: float,
      positionY: float,
      positionZ: float
    ): void {
      if (this._body === null) {
        if (!this._createBody()) return;
      }
      const body = this._body!;

      this._sharedData.bodyInterface.AddImpulse(
        body.GetID(),
        this.getVec3(impulseX, impulseY, impulseZ),
        this.getRVec3(
          positionX * this._sharedData.worldInvScale,
          positionY * this._sharedData.worldInvScale,
          positionZ * this._sharedData.worldInvScale
        )
      );
    }

    applyImpulseAtCenter(
      impulseX: float,
      impulseY: float,
      impulseZ: float
    ): void {
      if (this._body === null) {
        if (!this._createBody()) return;
      }
      const body = this._body!;

      this._sharedData.bodyInterface.AddImpulse(
        body.GetID(),
        this.getVec3(impulseX, impulseY, impulseZ)
      );
    }

    applyImpulseTowardPosition(
      length: float,
      towardX: float,
      towardY: float,
      towardZ: float
    ): void {
      if (this._body === null) {
        if (!this._createBody()) return;
      }
      const body = this._body!;

      const deltaX = towardX - this.owner3D.getX();
      const deltaY = towardY - this.owner3D.getY();
      const deltaZ = towardZ - this.owner3D.getZ();
      const distanceSq = deltaX * deltaX + deltaY * deltaY + deltaZ * deltaZ;
      if (distanceSq === 0) {
        return;
      }
      const ratio = length / Math.sqrt(distanceSq);

      this._sharedData.bodyInterface.AddImpulse(
        body.GetID(),
        this.getVec3(deltaX * ratio, deltaY * ratio, deltaZ * ratio)
      );
    }

    applyTorque(torqueX: float, torqueY: float, torqueZ: float): void {
      if (this._body === null) {
        if (!this._createBody()) return;
      }
      const body = this._body!;

      this._sharedData.bodyInterface.AddTorque(
        body.GetID(),
        this.getVec3(
          gdjs.toRad(torqueX),
          gdjs.toRad(torqueY),
          gdjs.toRad(torqueZ)
        ),
        Jolt.EActivation_Activate
      );
    }

    applyAngularImpulse(
      angularImpulseX: float,
      angularImpulseY: float,
      angularImpulseZ: float
    ): void {
      if (this._body === null) {
        if (!this._createBody()) return;
      }
      const body = this._body!;

      this._sharedData.bodyInterface.AddAngularImpulse(
        body.GetID(),
        this.getVec3(
          gdjs.toRad(angularImpulseX),
          gdjs.toRad(angularImpulseY),
          gdjs.toRad(angularImpulseZ)
        )
      );
    }

    getMass(): float {
      if (this._body === null) {
        if (!this._createBody()) return 0;
      }
      const body = this._body!;

      return 1 / body.GetMotionProperties().GetInverseMass();
    }

    /**
     * @returns The inertia for a rotation around X axis of the object at its
     * default rotation (0°; 0°; 0°).
     */
    getInertiaAroundX(): float {
      if (this._body === null) {
        if (!this._createBody()) return 0;
      }
      const body = this._body!;

      return 1 / body.GetMotionProperties().GetInverseInertiaDiagonal().GetX();
    }

    /**
     * @returns The inertia for a rotation around Y axis of the object at its
     * default rotation (0°; 0°; 0°).
     */
    getInertiaAroundY(): float {
      if (this._body === null) {
        if (!this._createBody()) return 0;
      }
      const body = this._body!;

      return 1 / body.GetMotionProperties().GetInverseInertiaDiagonal().GetY();
    }

    /**
     * @returns The inertia for a rotation around Z axis of the object at its
     * default rotation (0°; 0°; 0°).
     */
    getInertiaAroundZ(): float {
      if (this._body === null) {
        if (!this._createBody()) return 0;
      }
      const body = this._body!;

      return 1 / body.GetMotionProperties().GetInverseInertiaDiagonal().GetZ();
    }

    getMassCenterX(): float {
      if (this._body === null) {
        if (!this._createBody()) return 0;
      }
      const body = this._body!;

      return (
        body.GetCenterOfMassPosition().GetX() * this._sharedData.worldScale
      );
    }

    getMassCenterY(): float {
      if (this._body === null) {
        if (!this._createBody()) return 0;
      }
      const body = this._body!;

      return (
        body.GetCenterOfMassPosition().GetY() * this._sharedData.worldScale
      );
    }

    getMassCenterZ(): float {
      if (this._body === null) {
        if (!this._createBody()) return 0;
      }
      const body = this._body!;

      return (
        body.GetCenterOfMassPosition().GetZ() * this._sharedData.worldScale
      );
    }

    onContactBegin(otherBehavior: Physics3DRuntimeBehavior): void {
      this._currentContacts.push(otherBehavior);

      // There might be contacts that end during the frame and
      // start again right away. It is considered a glitch
      // and should not be detected.
      let i = this._contactsEndedThisFrame.indexOf(otherBehavior);
      if (i !== -1) {
        this._contactsEndedThisFrame.splice(i, 1);
      } else {
        this._contactsStartedThisFrame.push(otherBehavior);
      }
    }

    onContactEnd(otherBehavior: Physics3DRuntimeBehavior): void {
      this._contactsEndedThisFrame.push(otherBehavior);

      const index = this._currentContacts.indexOf(otherBehavior);
      if (index !== -1) {
        this._currentContacts.splice(index, 1);
      }
    }

    canCollideAgainst(otherBehavior: gdjs.Physics3DRuntimeBehavior): boolean {
      return (
        (this.getMasksAccordingToBodyType() &
          otherBehavior.getLayersAccordingToBodyType()) !==
        0
      );
    }

    static areObjectsColliding(
      object1: gdjs.RuntimeObject,
      object2: gdjs.RuntimeObject,
      behaviorName: string
    ): boolean {
      const behavior1 = object1.getBehavior(
        behaviorName
      ) as Physics3DRuntimeBehavior | null;
      if (!behavior1) return false;
      if (behavior1.collisionChecker.isColliding(object2)) {
        return true;
      }
      // We need to check both sides because collision between Physics3D and
      // Character3D are only known by the character.
      const behavior2 = object2.getBehavior(
        behaviorName
      ) as Physics3DRuntimeBehavior | null;
      if (!behavior2) return false;
      return behavior2.collisionChecker.isColliding(object1);
    }

    static hasCollisionStartedBetween(
      object1: gdjs.RuntimeObject,
      object2: gdjs.RuntimeObject,
      behaviorName: string
    ): boolean {
      const behavior1 = object1.getBehavior(
        behaviorName
      ) as Physics3DRuntimeBehavior | null;
      if (!behavior1) return false;
      if (behavior1.collisionChecker.hasCollisionStartedWith(object2)) {
        return true;
      }
      // We need to check both sides because collision between Physics3D and
      // Character3D are only known by the character.
      const behavior2 = object2.getBehavior(
        behaviorName
      ) as Physics3DRuntimeBehavior | null;
      if (!behavior2) return false;
      return behavior2.collisionChecker.hasCollisionStartedWith(object1);
    }

    static hasCollisionStoppedBetween(
      object1: gdjs.RuntimeObject,
      object2: gdjs.RuntimeObject,
      behaviorName: string
    ): boolean {
      const behavior1 = object1.getBehavior(
        behaviorName
      ) as Physics3DRuntimeBehavior | null;
      if (!behavior1) return false;
      if (behavior1.collisionChecker.hasCollisionStoppedWith(object2)) {
        return true;
      }
      // We need to check both sides because collision between Physics3D and
      // Character3D are only known by the character.
      const behavior2 = object2.getBehavior(
        behaviorName
      ) as Physics3DRuntimeBehavior | null;
      if (!behavior2) return false;
      return behavior2.collisionChecker.hasCollisionStoppedWith(object1);
    }
  }

  gdjs.registerBehavior(
    'Physics3D::Physics3DBehavior',
    gdjs.Physics3DRuntimeBehavior
  );

  /** @category Behaviors > Physics 3D */
  export namespace Physics3DRuntimeBehavior {
    /**
     * Allow extensions relying on the 3D physics to customize its
     * behavior a bit.
     */
    export interface Physics3DHook {
      /**
       * Called before the physics engine step.
       */
      doBeforePhysicsStep(timeDelta: float): void;
    }

    export interface BodyUpdater {
      createAndAddBody(): Jolt.Body | null;
      updateObjectFromBody(): void;
      updateBodyFromObject(timeDelta?: float): void;
      recreateShape(): void;
      destroyBody(): void;
    }

    export class DefaultBodyUpdater
      implements gdjs.Physics3DRuntimeBehavior.BodyUpdater
    {
      behavior: gdjs.Physics3DRuntimeBehavior;

      constructor(behavior: gdjs.Physics3DRuntimeBehavior) {
        this.behavior = behavior;
      }

      createAndAddBody(): Jolt.Body | null {
        const { behavior } = this;
        const { _sharedData } = behavior;

        const shape = behavior.createShape();
        const bodyCreationSettings = new Jolt.BodyCreationSettings(
          shape,
          behavior._getPhysicsPosition(_sharedData.getRVec3(0, 0, 0)),
          behavior._getPhysicsRotation(_sharedData.getQuat(0, 0, 0, 1)),
          // Surfaces can't be moved by the physics engine.
          behavior.bodyType === 'Static' || behavior.owner.getSurface()
            ? Jolt.EMotionType_Static
            : behavior.bodyType === 'Kinematic'
              ? Jolt.EMotionType_Kinematic
              : Jolt.EMotionType_Dynamic,
          behavior.getBodyLayer()
        );
        behavior.releaseShapeAfterUse(shape);
        bodyCreationSettings.mMotionQuality = behavior.bullet
          ? Jolt.EMotionQuality_LinearCast
          : Jolt.EMotionQuality_Discrete;
        bodyCreationSettings.mAllowedDOFs = behavior.fixedRotation
          ? Jolt.EAllowedDOFs_TranslationX |
            Jolt.EAllowedDOFs_TranslationY |
            Jolt.EAllowedDOFs_TranslationZ
          : Jolt.EAllowedDOFs_All;
        bodyCreationSettings.mFriction = behavior.friction;
        bodyCreationSettings.mRestitution = behavior.restitution;
        bodyCreationSettings.mLinearDamping = behavior.linearDamping;
        bodyCreationSettings.mAngularDamping = behavior.angularDamping;
        bodyCreationSettings.mGravityFactor = behavior.gravityScale;
        if (behavior.massOverride > 0) {
          bodyCreationSettings.mOverrideMassProperties =
            Jolt.EOverrideMassProperties_CalculateInertia;
          bodyCreationSettings.mMassPropertiesOverride.mMass =
            behavior.massOverride;
        }

        const bodyInterface = _sharedData.bodyInterface;
        const body = bodyInterface.CreateBody(bodyCreationSettings);
        Jolt.destroy(bodyCreationSettings);
        _sharedData.queueBodyAddition(body);
        return body;
      }

      updateObjectFromBody() {
        const { behavior } = this;
        const { _body } = behavior;
        // Copy transform from body to the GD object.
        // The body is null when the behavior was either deactivated or the object deleted.
        // It would be useless to try to recreate it as updateBodyFromObject already does it.
        // If the body is null, we just don't do anything
        // (but still run the physics simulation - this is independent).
        if (_body !== null && _body.IsActive()) {
          behavior._moveObjectToPhysicsPosition(_body.GetPosition());
          behavior._moveObjectToPhysicsRotation(_body.GetRotation());
        }
      }

      updateBodyFromObject(timeDelta: float = 0) {
        const { behavior } = this;
        const { owner3D, _sharedData } = behavior;
        if (behavior._body === null) {
          if (!behavior._createBody()) return;
        }
        const body = behavior._body!;

        if (
          this.behavior._objectOldX !== owner3D.getX() ||
          this.behavior._objectOldY !== owner3D.getY() ||
          this.behavior._objectOldZ !== owner3D.getZ() ||
          this.behavior._objectOldRotationX !== owner3D.getRotationX() ||
          this.behavior._objectOldRotationY !== owner3D.getRotationY() ||
          this.behavior._objectOldRotationZ !== owner3D.getAngle()
        ) {
          const bodyId = body.GetID();
          const position = this.behavior._getPhysicsPosition(
            _sharedData.getRVec3(0, 0, 0)
          );
          const rotation = this.behavior._getPhysicsRotation(
            _sharedData.getQuat(0, 0, 0, 1)
          );
          if (behavior.isKinematic() && timeDelta > 0) {
            _sharedData.bodyInterface.MoveKinematic(
              bodyId,
              position,
              rotation,
              timeDelta
            );
          } else {
            _sharedData.bodyInterface.SetPositionAndRotationWhenChanged(
              bodyId,
              position,
              rotation,
              Jolt.EActivation_Activate
            );
          }
          Jolt.destroy(bodyId);
        }
      }

      recreateShape() {
        const { behavior } = this;
        const { _sharedData } = behavior;
        if (behavior._body === null) {
          if (!behavior._createBody()) return;
        }
        const body = behavior._body!;

        const bodyInterface = _sharedData.bodyInterface;
        const shape = behavior.createShape();
        bodyInterface.SetShape(
          body.GetID(),
          shape,
          true,
          Jolt.EActivation_Activate
        );
        behavior.releaseShapeAfterUse(shape);
      }

      destroyBody() {
        const { behavior } = this;
        const { _sharedData } = behavior;
        if (behavior._body !== null) {
          const bodyId = behavior._body.GetID();
          _sharedData.unregisterBody(behavior._body);
          if (_sharedData.bodyInterface.IsAdded(bodyId)) {
            _sharedData.bodyInterface.RemoveBody(bodyId);
          } else {
            _sharedData.cancelPendingBodyAddition(
              bodyId.GetIndexAndSequenceNumber()
            );
          }
          _sharedData.bodyInterface.DestroyBody(bodyId);
          Jolt.destroy(bodyId);
          behavior.releaseCurrentShape();
          behavior._body = null;
        }
      }
    }

    export interface CollisionChecker {
      isColliding(object: gdjs.RuntimeObject): boolean;
      hasCollisionStartedWith(object: gdjs.RuntimeObject): boolean;
      hasCollisionStoppedWith(object: gdjs.RuntimeObject): boolean;
    }

    /**
     * The default collision checker uses the contacts found while
     * stepping the physics simulation. For characters, another one is used
     * as characters are simulated before the rest of the physics simulation.
     */
    export class DefaultCollisionChecker implements CollisionChecker {
      behavior: gdjs.Physics3DRuntimeBehavior;

      constructor(behavior: gdjs.Physics3DRuntimeBehavior) {
        this.behavior = behavior;
      }

      isColliding(object: gdjs.RuntimeObject): boolean {
        if (
          this.behavior._currentContacts.some(
            (behavior) => behavior.owner === object
          )
        ) {
          return true;
        }
        return this.behavior._contactsStartedThisFrame.some(
          (behavior) => behavior.owner === object
        );
      }

      hasCollisionStartedWith(object: gdjs.RuntimeObject): boolean {
        return this.behavior._contactsStartedThisFrame.some(
          (behavior) => behavior.owner === object
        );
      }

      hasCollisionStoppedWith(object: gdjs.RuntimeObject): boolean {
        return this.behavior._contactsEndedThisFrame.some(
          (behavior) => behavior.owner === object
        );
      }
    }
  }
}
