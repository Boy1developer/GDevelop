// @ts-check
describe('LOD3D runtime logic', () => {
  const assertEquals = (actual, expected) => {
    if (actual !== expected) {
      throw new Error(`Expected ${expected}, got ${actual}`);
    }
  };
  test('selects LOD levels in cull, low, medium priority order', () => {
    assertEquals(gdjs.getLOD3DLevel(120, 100, 80, 50), 3);
    assertEquals(gdjs.getLOD3DLevel(90, 100, 80, 50), 2);
    assertEquals(gdjs.getLOD3DLevel(60, 100, 80, 50), 1);
    assertEquals(gdjs.getLOD3DLevel(20, 100, 80, 50), 0);
    assertEquals(gdjs.getLOD3DLevel(100, 0, 0, 0), 0);
  });

  test('applies sleep threshold and wake hysteresis', () => {
    assertEquals(gdjs.shouldLOD3DObjectSleep(100, false, 100, 10, true), true);
    assertEquals(gdjs.shouldLOD3DObjectSleep(91, true, 100, 10, true), true);
    assertEquals(gdjs.shouldLOD3DObjectSleep(89, true, 100, 10, true), false);
    assertEquals(gdjs.shouldLOD3DObjectSleep(500, false, 0, 10, true), false);
    assertEquals(
      gdjs.shouldLOD3DObjectSleep(500, false, 100, 10, false),
      false
    );
  });

  test('limits state switches per frame and allows unlimited budget at zero', () => {
    assertEquals(gdjs.canLOD3DSwitchState(0, 2), true);
    assertEquals(gdjs.canLOD3DSwitchState(1, 2), true);
    assertEquals(gdjs.canLOD3DSwitchState(2, 2), false);
    assertEquals(gdjs.canLOD3DSwitchState(100, 0), true);
  });
});
