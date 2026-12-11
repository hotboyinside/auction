import { uploadLimits } from '../../constants/uploads.js'

export function createUploadConcurrency() {
  const activeBySeller = new Map<string, number>()
  let active = 0

  return {
    tryAcquire(sellerId: string) {
      const sellerActive = activeBySeller.get(sellerId) ?? 0

      if (
        sellerActive >= uploadLimits.concurrentPerSeller ||
        active >= uploadLimits.concurrentPerReplica
      ) {
        return
      }

      active++
      activeBySeller.set(sellerId, sellerActive + 1)

      return () => {
        active--
        const remaining = activeBySeller.get(sellerId)! - 1

        if (remaining === 0) {
          activeBySeller.delete(sellerId)
        } else {
          activeBySeller.set(sellerId, remaining)
        }
      }
    },
  }
}
