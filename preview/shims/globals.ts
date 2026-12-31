class B extends Uint8Array { static from(x: any): any { return x instanceof ArrayBuffer ? new B(x) : new B(Uint8Array.from(x).buffer); } equals(o: Uint8Array) { return this.length === o.length && this.every((v, i) => v === o[i]); } toString() { return String.fromCharCode(...this); } } // eslint-disable-line @typescript-eslint/no-explicit-any
export { B as Buffer };
