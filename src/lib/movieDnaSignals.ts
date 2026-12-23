export type MovieDnaSignalInput = {
  genre?: string | null
  short_description?: string | null
  full_description?: string | null
  identity_summary_en?: string | null
  source_summary_en?: string | null
  scene_clues_en?: string[] | null
}

export type MovieDnaSignals = {
  genre_tags: string[]
  mood_tags: string[]
  theme_tags: string[]
  emotional_tags: string[]
  story_tags: string[]
  visual_tags: string[]
  setting_tags: string[]
  character_tags: string[]
}

type SignalRule = {
  field: Exclude<keyof MovieDnaSignals, 'genre_tags'>
  tag: string
  patterns: RegExp[]
}

// Small, transparent vocabulary-based fallbacks. These are deliberately
// conservative: curated admin DNA remains authoritative when present.
const SIGNAL_RULES: SignalRule[] = [
  { field: 'mood_tags', tag: 'Dark', patterns: [/\bdark\b/i, /\bgrim\b/i, /\bbleak\b/i, /\bgritty\b/i] },
  { field: 'mood_tags', tag: 'Funny', patterns: [/\bcomedy\b/i, /\bfunny\b/i, /\bhilarious\b/i, /\bhumou?r\b/i, /\bsatire\b/i] },
  { field: 'mood_tags', tag: 'Scary', patterns: [/\bhorror\b/i, /\bscary\b/i, /\bterrifying\b/i, /\bhaunted\b/i] },
  { field: 'mood_tags', tag: 'Suspenseful', patterns: [/\bsuspense\b/i, /\bthriller\b/i, /\bhigh stakes\b/i, /\bcat and mouse\b/i] },
  { field: 'mood_tags', tag: 'Emotional', patterns: [/\bemotional\b/i, /\bheartwarming\b/i, /\bheartbreaking\b/i, /\btearjerker\b/i] },
  { field: 'mood_tags', tag: 'Hopeful', patterns: [/\bhopeful\b/i, /\binspiring\b/i, /\buplifting\b/i, /\boptimistic\b/i] },
  { field: 'mood_tags', tag: 'Romantic', patterns: [/\bromance\b/i, /\bromantic\b/i, /\blove story\b/i] },
  { field: 'mood_tags', tag: 'Mysterious', patterns: [/\bmystery\b/i, /\bmysterious\b/i, /\bunsolved\b/i, /\bhidden truth\b/i] },

  { field: 'theme_tags', tag: 'Family', patterns: [/\bfamily\b/i, /\bparent(?:s|hood)?\b/i, /\bgrand(?:father|mother|parent|son|daughter|child)\b/i] },
  { field: 'theme_tags', tag: 'Friendship', patterns: [/\bfriends?\b/i, /\bfriendship\b/i, /\bbuddy\b/i, /\bcompanionship\b/i] },
  { field: 'theme_tags', tag: 'Identity', patterns: [/\bidentity\b/i, /\bself discovery\b/i, /\bwho they are\b/i, /\bdouble life\b/i] },
  { field: 'theme_tags', tag: 'Justice', patterns: [/\bjustice\b/i, /\btrial\b/i, /\blegal system\b/i, /\binjustice\b/i] },
  { field: 'theme_tags', tag: 'Courage', patterns: [/\bcourage\b/i, /\bbrave\b/i, /\bbravery\b/i, /\bface their fears\b/i] },
  { field: 'theme_tags', tag: 'Freedom', patterns: [/\bfreedom\b/i, /\bliberation\b/i, /\boppression\b/i, /\besca(?:pe|ping) captivity\b/i] },
  { field: 'theme_tags', tag: 'Love', patterns: [/\\bromance\\b/i, /\\bromantic relationship\\b/i, /\\blove story\\b/i, /\\bfall(?:s|ing)? in love\\b/i] },
  { field: 'theme_tags', tag: 'Sacrifice', patterns: [/\bsacrifice\b/i, /\bsacrifices\b/i, /\bselfless\b/i, /\brisk(?:s|ing)? everything\b/i] },
  { field: 'theme_tags', tag: 'Revenge', patterns: [/\brevenge\b/i, /\bvengeance\b/i, /\bavenge\b/i, /\bpayback\b/i] },
  { field: 'theme_tags', tag: 'Survival', patterns: [/\bsurvival\b/i, /\bsurvive\b/i, /\bstay alive\b/i, /\bstranded\b/i] },
  { field: 'theme_tags', tag: 'Power and corruption', patterns: [/\bcorruption\b/i, /\babuse of power\b/i, /\bpower struggle\b/i, /\bdictator\b/i] },
  { field: 'theme_tags', tag: 'Memory', patterns: [/\\bmemory loss\\b/i, /\\bamnesia\\b/i, /\\berased memories\\b/i, /\\bregain(?:s|ed)? (?:their )?memories\\b/i, /\\bforgotten past\\b/i] },
  { field: 'theme_tags', tag: 'Coming of age', patterns: [/\bcoming of age\b/i, /\bgrowing up\b/i, /\badolescen(?:t|ce)\b/i] },

  { field: 'emotional_tags', tag: 'Belonging', patterns: [/\bbelong(?:s|ing)?\b/i, /\boutsider\b/i, /\bfind(?:s|ing)? a place\b/i] },
  { field: 'emotional_tags', tag: 'Loss and grief', patterns: [/\bgrief\b/i, /\bmourn(?:s|ing)?\b/i, /\bloss of\b/i, /\bbereavement\b/i] },
  { field: 'emotional_tags', tag: 'Trust and betrayal', patterns: [/\btrust\b/i, /\bbetray(?:al|s|ed)?\b/i, /\bdeception\b/i] },
  { field: 'emotional_tags', tag: 'Hope', patterns: [/\bhope\b/i, /\bnew beginning\b/i, /\bsecond chance\b/i, /\bredemption\b/i] },

  { field: 'story_tags', tag: 'Time travel', patterns: [/\btime travel\b/i, /\btime machine\b/i, /\btime loop\b/i, /\btemporal paradox\b/i] },
  { field: 'story_tags', tag: 'Survival story', patterns: [/\bsurvival\b/i, /\bstruggle to survive\b/i, /\bstranded\b/i, /\blast survivor\b/i] },
  { field: 'story_tags', tag: 'Rescue mission', patterns: [/\brescue\b/i, /\bsave(?:s|d|ing)? (?:the|his|her|their|a|an)\b/i, /\bmission to save\b/i] },
  { field: 'story_tags', tag: 'Journey', patterns: [/\bjourney\b/i, /\broad trip\b/i, /\bquest\b/i, /\bexpedition\b/i, /\bvoyage\b/i] },
  { field: 'story_tags', tag: 'Investigation', patterns: [/\binvestigat(?:e|es|ed|ing|ion)\b/i, /\bdetective\b/i, /\bsolve(?:s|d)? (?:the )?(?:mystery|crime)\b/i] },
  { field: 'story_tags', tag: 'Heist', patterns: [/\bheist\b/i, /\brob(?:bery|s|bed)\b/i, /\bstolen treasure\b/i] },
  { field: 'story_tags', tag: 'Escape', patterns: [/\bescape\b/i, /\bbreak out\b/i, /\bprison break\b/i, /\bon the run\b/i] },
  { field: 'story_tags', tag: 'Revenge', patterns: [/\brevenge\b/i, /\bvengeance\b/i, /\bseeking revenge\b/i] },
  { field: 'story_tags', tag: 'Mystery', patterns: [/\bmystery\b/i, /\bwhodunit\b/i, /\bunsolved\b/i, /\bhidden secret\b/i] },
  { field: 'story_tags', tag: 'Found family', patterns: [/\bfound family\b/i, /\bchosen family\b/i, /\bunlikely family\b/i] },
  { field: 'story_tags', tag: 'Coming of age', patterns: [/\bcoming of age\b/i, /\bgrowing up\b/i, /\badolescen(?:t|ce)\b/i] },

  { field: 'visual_tags', tag: 'Animated', patterns: [/\banimat(?:ed|ion)\b/i, /\bcartoon\b/i, /\bstop motion\b/i] },
  { field: 'visual_tags', tag: 'Black and white', patterns: [/\bblack and white\b/i, /\bmonochrome\b/i] },
  { field: 'visual_tags', tag: 'Gothic atmosphere', patterns: [/\bgothic\b/i, /\bshadowy\b/i, /\bdecaying mansion\b/i] },
  { field: 'visual_tags', tag: 'Dreamlike', patterns: [/\bdreamlike\b/i, /\bsurreal\b/i, /\bvisual hallucination\b/i] },

  { field: 'setting_tags', tag: 'Outer space', patterns: [/\bouter space\b/i, /\bspace station\b/i, /\bspaceship\b/i, /\bgalaxy\b/i, /\balien planet\b/i] },
  { field: 'setting_tags', tag: 'Future', patterns: [/\bdistant future\b/i, /\bnear future\b/i, /\bfuturistic\b/i, /\bpost apocalyptic\b/i] },
  { field: 'setting_tags', tag: 'Small town', patterns: [/\bsmall town\b/i, /\bquiet town\b/i, /\bvillage\b/i, /\brural town\b/i] },
  { field: 'setting_tags', tag: 'City', patterns: [/\bmetropolis\b/i, /\bbig city\b/i, /\burban setting\b/i, /\bdowntown\b/i] },
  { field: 'setting_tags', tag: 'Forest', patterns: [/\bforest\b/i, /\bjungle\b/i, /\bwoodland\b/i, /\brainforest\b/i] },
  { field: 'setting_tags', tag: 'Ocean', patterns: [/\bunderwater\b/i, /\bdeep sea\b/i, /\bocean\b/i, /\bsubmarine\b/i] },
  { field: 'setting_tags', tag: 'Desert', patterns: [/\bdesert\b/i, /\bwasteland\b/i, /\bdunes\b/i] },
  { field: 'setting_tags', tag: 'School', patterns: [/\bhigh school\b/i, /\bboarding school\b/i, /\bclassroom\b/i] },
  { field: 'setting_tags', tag: 'Prison', patterns: [/\bprison\b/i, /\bjail\b/i, /\bprisoner\b/i, /\binmate\b/i] },

  { field: 'character_tags', tag: 'Detective', patterns: [/\bdetective\b/i, /\binvestigator\b/i, /\bprivate eye\b/i] },
  { field: 'character_tags', tag: 'Spy', patterns: [/\bspy\b/i, /\bspies\b/i, /\bsecret agent\b/i, /\bundercover agent\b/i] },
  { field: 'character_tags', tag: 'Alien', patterns: [/\balien\b/i, /\bextraterrestrial\b/i, /\bfrom another planet\b/i] },
  { field: 'character_tags', tag: 'Robot or AI', patterns: [/\brobot\b/i, /\bandroid\b/i, /\bartificial intelligence\b/i, /\bcyborg\b/i] },
  { field: 'character_tags', tag: 'Monster', patterns: [/\bmonster\b/i, /\bcreature\b/i, /\bgiant beast\b/i] },
  { field: 'character_tags', tag: 'Ghost', patterns: [/\bghost\b/i, /\bspirit\b/i, /\bhaunting\b/i, /\bparanormal\b/i] },
  { field: 'character_tags', tag: 'Vampire', patterns: [/\bvampire\b/i, /\bbloodsucker\b/i] },
  { field: 'character_tags', tag: 'Zombie', patterns: [/\bzombie\b/i, /\bliving dead\b/i, /\binfected\b/i] },
  { field: 'character_tags', tag: 'Wizard or witch', patterns: [/\bwizard\b/i, /\bwitch\b/i, /\bsorcerer\b/i, /\bspellcaster\b/i] },
  { field: 'character_tags', tag: 'Astronaut', patterns: [/\bastronaut\b/i, /\bcosmonaut\b/i, /\bspace crew\b/i] },
  { field: 'character_tags', tag: 'Pirate', patterns: [/\bpirate\b/i, /\bbuccaneer\b/i] },
  { field: 'character_tags', tag: 'Doctor', patterns: [/\bdoctor\b/i, /\bphysician\b/i, /\bsurgeon\b/i] },
  { field: 'character_tags', tag: 'Teacher', patterns: [/\bteacher\b/i, /\bprofessor\b/i, /\bschoolteacher\b/i] },
  { field: 'character_tags', tag: 'Superhero', patterns: [/\bsuperhero\b/i, /\bsuper hero\b/i, /\bmasked hero\b/i] },
  { field: 'character_tags', tag: 'Animal companion', patterns: [/\btalking animal\b/i, /\banimal companion\b/i, /\bpet\b/i] },
]

function uniqueNonEmpty(values: string[]) {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))]
}

export function inferMovieDnaSignals(input: MovieDnaSignalInput): MovieDnaSignals {
  const text = [
    input.short_description,
    input.full_description,
    input.identity_summary_en,
    input.source_summary_en,
    ...(input.scene_clues_en ?? []),
  ].filter((value): value is string => Boolean(value?.trim())).join(' ').normalize('NFKC')

  const signals: MovieDnaSignals = {
    genre_tags: uniqueNonEmpty((input.genre ?? '').split(/[,;|/&]+/)),
    mood_tags: [],
    theme_tags: [],
    emotional_tags: [],
    story_tags: [],
    visual_tags: [],
    setting_tags: [],
    character_tags: [],
  }

  for (const rule of SIGNAL_RULES) {
    if (rule.patterns.some((pattern) => pattern.test(text))) {
      signals[rule.field].push(rule.tag)
    }
  }

  for (const key of Object.keys(signals) as Array<keyof MovieDnaSignals>) {
    signals[key] = uniqueNonEmpty(signals[key])
  }

  return signals
}
