// Los estudios detrás de lo que dice la app, con un nombre que se entiende y su link. Core solo guarda el código ("F21"),
// el mismo de docs/research/conocimiento-deportes.md ("Fuentes"); el test revisa que cada link sea el de ese documento.

export type SourceLink = { label: string; url: string };

const SOURCES: Record<string, SourceLink> = {
  F3: { label: "Músculos del tren superior al nadar crol", url: "https://www.mdpi.com/3524878" },
  F4: { label: "Revisión: músculos al nadar crol (2023)", url: "https://doi.org/10.52082/jssm.2023.1" },
  F6: { label: "Revisión: el saque de tenis", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3445225" },
  F7: { label: "Músculos del hombro en el saque de tenis (2007)", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC2465270" },
  F8: { label: "Revisión: la derecha en el tenis (2013)", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3761830" },
  F9: { label: "Músculos del antebrazo en tenistas con y sin codo de tenista", url: "https://hira.hope.ac.uk/610/" },
  F21: { label: "Guía de ejercicio para adultos del Colegio Americano de Medicina del Deporte (2011)", url: "https://pubmed.ncbi.nlm.nih.gov/21694556/" },
  F34: { label: "Músculos de la pierna al patear en fútbol (2007)", url: "https://doi.org/10.2519/jospt.2007.2255" },
  F35: { label: "Músculos al patear en futbolistas de élite y aficionados (2026)", url: "https://doi.org/10.52082/jssm.2026.807" },
  F36: { label: "Músculos de la pierna al caminar en subida (2012)", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3262943" },
  F37: { label: "Estabilidad al caminar en trotadora inclinada (2023)", url: "https://formative.jmir.org/2023/1/e42769" },
  F38: { label: "Músculos al correr más rápido (2005)", url: "https://doi.org/10.1080/02640410400021575" },
  F39: { label: "Revisión: músculos en el press de banca (2017)", url: "https://doi.org/10.1371/journal.pone.0171632" },
  F40: { label: "Revisión: músculos en la sentadilla (2022)", url: "https://dialnet.unirioja.es/descarga/articulo/8406702.pdf" },
  F41: { label: "Revisión: músculos en el peso muerto (2020)", url: "https://doi.org/10.1371/journal.pone.0229507" },
  F42: { label: "Músculos en ejercicios de espalda (2004)", url: "https://doi.org/10.1186/1476-5918-3-4" },
  F43: { label: "Revisión: músculos en el hip thrust (2019)", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC6544005" },
  F50: { label: "Músculos del tronco al nadar crol, tesis doctoral (2019)", url: "https://ses.library.usyd.edu.au/handle/2123/20906" },
  F51: { label: "Cuánto varía el trabajo muscular al nadar crol (2015)", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC4682934" },
  F52: { label: "Músculos del tronco en el saque de tenis (2009)", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC2770553" },
  F56: { label: "Daño muscular al caminar en bajada (2017)", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC5348007" },
  F57: { label: "Guía de entrenamiento de fuerza del Colegio Americano de Medicina del Deporte (2026)", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC12965823" },
  F58: { label: "Músculos en ejercicios de hombro (2020)", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC7706677" },
  F59: { label: "Músculos en las dominadas (2017)", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC5548150" },
  F60: { label: "Músculos en ejercicios de tríceps, estudio financiado por el Consejo Americano de Ejercicio", url: "https://acefitness.org/certifiednewsarticle/1562/ace-sponsored-research-best-triceps-exercises/" },
  F61: { label: "Músculos en el curl de bíceps (2018)", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC6047503" },
  F62: { label: "Revisión: músculos en la prensa de piernas (2020)", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC7369968" },
  F63: { label: "Revisión: ejercicios para el glúteo mayor (2020)", url: "https://jssm.org/19-1-195.p_d_f" },
  F64: { label: "Revisión: músculos del abdomen y la espalda baja (2020)", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC7345922" },
  F66: { label: "Revisión: el calentamiento y el rendimiento (2010)", url: "https://search.pedro.org.au/search-results/record-detail/24982" },
  F68: { label: "Clínica Mayo: calentar y volver a la calma", url: "https://www.mayoclinic.org/healthy-lifestyle/fitness/in-depth/exercise/art-20045517" },
  F69: { label: "Revisión: el calentamiento FIFA 11+ en fútbol (2017)", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC5704377" },
  F70: { label: "Calentamiento en tenistas jóvenes (2016)", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC4829215" },
  F71: { label: "U.S. Masters Swimming: cómo armar un entrenamiento de natación (2023)", url: "https://www.usms.org/fitness-and-training/articles-and-videos/articles/how-to-write-a-swimming-workout" },
  F72: { label: "Entrenamiento 10-20-30 en corredores (2012)", url: "https://pubmed.ncbi.nlm.nih.gov/22556401/" },
  F73: { label: "Qué es una intensidad moderada o vigorosa (2021)", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC8493117/" },
  F74: { label: "Parques Estatales de California: consejos para caminar en senderos", url: "https://parks.ca.gov/?page_id=24050" },
};

/** Los links de esos códigos, sin repetir. Un código sin nombre se omite: el test impide que llegue a pasar. */
export function sourceLinks(codes: readonly string[]): SourceLink[] {
  return [...new Set(codes)].flatMap((c) => (SOURCES[c] ? [SOURCES[c]] : []));
}
