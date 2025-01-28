import sampleSize from 'lodash.samplesize';

export class Memory<T> {
  samples: T[];

  constructor(
    private maxMemory: number,
    private cleanup?: (samples: T[]) => void,
  ) {
    this.maxMemory = maxMemory;
    this.samples = new Array<T>();
  }

  clear() {
    if (this.cleanup) {
      this.cleanup(this.samples);
    }
    this.samples = [];
  }

  addSample(...samples: T[]) {
    this.samples.push(...samples);
    if (this.samples.length > this.maxMemory) {
      const samplesToDelete = this.samples.splice(0, samples.length);
      if (this.cleanup) {
        this.cleanup(samplesToDelete);
      }
    }
  }

  sample(nSamples: number) {
    // TODO: Is there a simple solution to avoid the lodash dependency?
    return sampleSize(this.samples, nSamples);
  }
}
