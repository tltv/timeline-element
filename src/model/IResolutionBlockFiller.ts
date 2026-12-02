export interface IResolutionBlockFiller {
  fillResolutionBlock(index: number, date: Date, currentYear: string, lastTimelineBlock: boolean): void;

  setup(): void;
}
