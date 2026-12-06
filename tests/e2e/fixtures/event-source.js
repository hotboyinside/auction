class FakeEventSource extends EventTarget {
  static CONNECTING = 0
  static OPEN = 1
  static CLOSED = 2
  static streams = []
  readyState = FakeEventSource.CONNECTING

  constructor() {
    super()
    FakeEventSource.streams.push(this)
  }

  close() {
    this.readyState = FakeEventSource.CLOSED
  }
}

Object.defineProperty(window, 'EventSource', { value: FakeEventSource })
window.auctionStreamTest = {
  send(data, index = FakeEventSource.streams.length - 1) {
    const stream = FakeEventSource.streams[index]

    if (stream.readyState !== FakeEventSource.CLOSED) {
      stream.readyState = FakeEventSource.OPEN
    }

    stream.dispatchEvent(
      new MessageEvent('auction.snapshot', { data: JSON.stringify(data) }),
    )
  },
  fail(closed) {
    const stream = FakeEventSource.streams.at(-1)
    stream.readyState = closed
      ? FakeEventSource.CLOSED
      : FakeEventSource.CONNECTING
    stream.onerror?.()
  },
  counts() {
    return {
      total: FakeEventSource.streams.length,
      active: FakeEventSource.streams.filter(
        (stream) => stream.readyState !== FakeEventSource.CLOSED,
      ).length,
    }
  },
}
