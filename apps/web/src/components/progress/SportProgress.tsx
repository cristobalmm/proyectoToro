import type { SportTheme } from "@/lib/sport-theme";
import { BarbellProgress } from "./BarbellProgress";
import { CourtProgress } from "./CourtProgress";
import { FieldProgress } from "./FieldProgress";
import { MatProgress } from "./MatProgress";
import { MountainProgress } from "./MountainProgress";
import { PoolProgress } from "./PoolProgress";
import type { ProgressSlide } from "./ProgressFrame";
import { TrackProgress } from "./TrackProgress";

const DRAWINGS: Record<
  SportTheme,
  (p: { slide: ProgressSlide }) => React.JSX.Element
> = {
  swimming: PoolProgress,
  tennis: CourtProgress,
  football: FieldProgress,
  hiking: MountainProgress,
  running: TrackProgress,
  gym: BarbellProgress,
  bodyweight: MatProgress,
};

/** El dibujo de progreso del deporte del tema (piscina, cancha, cerro, pista, barra o colchoneta). */
export function SportProgress({
  theme,
  slide,
}: {
  theme: SportTheme;
  slide: ProgressSlide;
}) {
  const Drawing = DRAWINGS[theme];
  return <Drawing slide={slide} />;
}
