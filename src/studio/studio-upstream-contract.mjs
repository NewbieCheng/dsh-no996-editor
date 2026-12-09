/** Version-specific upstream API contracts. Unknown versions fail closed. */
export function studioContract(version) {
  if (version === '0.4.0') return Object.freeze({ entry: 'openfilm/studio', originField: 'filmOrigin' });
  if (version === '0.5.2') return Object.freeze({ entry: 'openfilm/server', originField: 'pagesOrigin' });
  // 0.5.3–0.5.5 keep the 0.5.2 server surface (./server, pagesOrigin); 0.28 pins 0.5.5.
  if (version === '0.5.5') return Object.freeze({ entry: 'openfilm/server', originField: 'pagesOrigin' });
  throw new Error('Unsupported Studio contract');
}

/** Present a stable filmOrigin to the Host proxy without mutating the upstream instance. */
export function adaptStudioInstance(instance, version) {
  const { originField } = studioContract(version);
  if (originField === 'filmOrigin') return instance;
  if (!instance || typeof instance.close !== 'function' || typeof instance.pagesOrigin !== 'string' || !instance.pagesOrigin) throw new TypeError('Missing Studio pages origin');
  return { ...instance, filmOrigin: instance.pagesOrigin, close: (...args) => instance.close(...args) };
}

/**
 * @param version upstream base version (`0.5.5`), which selects the contract
 * @param kernelVersion what the installed kernel reports; our fork appends a build
 *   suffix (`0.5.5-no996.1`), so the health payload is compared against that
 */
export function matchesStudioHealth(instance, health, version, kernelVersion = version) {
  const { originField } = studioContract(version);
  const expected = instance?.filmOrigin;
  return typeof expected === 'string' && expected.length > 0 && health?.product === 'openfilm-studio'
    && health.version === kernelVersion && health.app === true && health[originField] === expected;
}
