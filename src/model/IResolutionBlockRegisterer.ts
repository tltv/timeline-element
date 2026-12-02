export interface IResolutionBlockRegisterer {
  registerResolutionBlock(index: number, date: Date, currentYear: string, lastTimelineBlock: boolean): void;
}
