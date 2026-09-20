import { safeEncodedText } from "./safe-text";

const acquiredLocks = new Map<string, Promise<void>>();

export async function acquireExclusiveLockFor(
  entityLockName: string,
): Promise<void> {
  let ready = acquiredLocks.get(entityLockName);
  if (ready === undefined) {
    ready = acquireExclusiveLock(entityLockName);
    acquiredLocks.set(entityLockName, ready);
  }
  await ready;
}

async function acquireExclusiveLock(entityLockName: string): Promise<void> {
  if (!("locks" in navigator)) {
    throw new Error("The Web Locks API is required to open MutationsDB safely");
  }

  let settleAcquired: (acquired: boolean) => void = () => undefined;
  let rejectAcquired: (reason: unknown) => void = () => undefined;
  const acquired = new Promise<boolean>((resolve, reject) => {
    settleAcquired = resolve;
    rejectAcquired = reject;
  });
  // The promise intentionally remains pending for this worker's lifetime. The
  // browser releases the lock when the worker or page is torn down.
  const hold = new Promise<void>(() => undefined);
  void navigator.locks
    .request(
      `eventsdb:${safeEncodedText(entityLockName)}`,
      { mode: "exclusive", ifAvailable: true },
      async (lock) => {
        if (lock === null) {
          settleAcquired(false);
          return;
        }
        settleAcquired(true);
        await hold;
      },
    )
    .catch(rejectAcquired);

  if (!(await acquired)) {
    throw new Error(`Entity with lock '${entityLockName}' is already in use.`);
  }
}
