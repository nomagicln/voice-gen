export class Reporter {
  private sticky = false;

  constructor(private silent: boolean) {}

  private isTTY(): boolean {
    return Boolean((process.stderr as NodeJS.WriteStream).isTTY);
  }

  log(line: string): void {
    if (this.silent) return;
    if (this.sticky) {
      process.stderr.write('\n');
      this.sticky = false;
    }
    process.stderr.write(`${line}\n`);
  }

  tick(line: string): void {
    if (this.silent) return;
    if (this.isTTY()) {
      process.stderr.write(`\r\x1b[2K${line}`);
      this.sticky = true;
    }
  }

  endTick(): void {
    if (this.sticky) {
      process.stderr.write('\n');
      this.sticky = false;
    }
  }
}
