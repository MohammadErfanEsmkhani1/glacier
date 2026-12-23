export type DetectiveSearchPlan = {
  queryText: string
  queryGroups: string[]
  groupWeights: number[]
  excludedGroups: string[]
  conceptKeys: string[]
}

type ConceptDefinition = {
  key: string
  weight: number
  triggers: string[]
  aliases: string[]
}

// This is a movie-domain vocabulary, not a list of supported whole queries.
// Any phrase is parsed into independent concepts, while unknown words remain
// searchable as their own clues. Synonyms are deliberately kept within one
// concept so "funny comedy" is not mistaken for two unrelated clues.
const CONCEPTS: ConceptDefinition[] = [
  { key: 'genre-superhero', weight: 1.5, triggers: ['superhero', 'superheroes', 'superhero movie', 'super hero', 'comic book hero', 'cape hero', 'ابر قهرمان', 'ابرقهرمان', 'hero', 'heroes'], aliases: ['superhero', 'superheroes', 'superheroic', 'superpowered', 'supervillain', 'supervillains', 'comic book', 'comic books', 'vigilante', 'masked hero', 'secret identity', 'metahuman', 'mutant', 'batman', 'superman', 'spider man', 'spiderman', 'wonder woman', 'iron man', 'captain america', 'justice league', 'avengers', 'marvel', 'dc comics', 'doomsday', 'darkseid', 'joker', 'قهرمان', 'قهرمانان', 'ابرقهرمان', 'hero', 'heroes', 'ابر قهرمان'] },
  { key: 'genre-scifi', weight: 1.3, triggers: ['science fiction', 'sci fi', 'scifi', 'space opera', 'علمی تخیلی', 'علم تخیلی'], aliases: ['science fiction', 'sci fi', 'science fictional', 'futuristic', 'future', 'space age', 'technology', 'advanced technology', 'alien world', 'علمی تخیلی', 'علم تخیلی'] },
  { key: 'genre-fantasy', weight: 1.25, triggers: ['fantasy', 'magical', 'magic', 'fairy tale', 'fairytale', 'فانتزی', 'جادویی'], aliases: ['fantasy', 'magical', 'magic', 'wizard', 'witch', 'sorcery', 'spell', 'spells', 'enchantment', 'mythical', 'mythology', 'fairy tale', 'fairytale', 'dragon', 'dragons', 'فانتزی', 'جادویی'] },
  { key: 'genre-horror', weight: 1.35, triggers: ['horror', 'scary', 'terrifying', 'frightening', 'ترسناک', 'وحشتناک'], aliases: ['horror', 'scary', 'terrifying', 'frightening', 'haunted', 'nightmare', 'fear', 'supernatural horror', 'slasher', 'psychological horror', 'monster movie', 'ترسناک', 'وحشت', 'وحشتناک'] },
  { key: 'genre-thriller', weight: 1.25, triggers: ['thriller', 'suspense', 'suspenseful', 'دلهره آور', 'هیجان انگیز'], aliases: ['thriller', 'suspense', 'suspenseful', 'tension', 'cat and mouse', 'conspiracy', 'paranoia', 'edge of your seat', 'دلهره آور', 'هیجان انگیز'] },
  { key: 'genre-mystery', weight: 1.25, triggers: ['mystery', 'whodunit', 'who done it', 'mysterious', 'معمایی', 'رازآلود'], aliases: ['mystery', 'mysterious', 'whodunit', 'detective story', 'puzzle', 'unsolved', 'secret', 'secrets', 'hidden truth', 'clue', 'clues', 'معمایی', 'رازآلود'] },
  { key: 'genre-crime', weight: 1.2, triggers: ['crime', 'criminal', 'gangster', 'mafia', 'organized crime', 'murder', 'robbery', 'theft', 'جنایی'], aliases: ['crime', 'criminal', 'gangster', 'mafia', 'organized crime', 'robbery', 'murder', 'thief', 'thieves', 'underworld', 'cartel', 'corruption', 'جنایی'] },
  { key: 'genre-comedy', weight: 1.15, triggers: ['comedy', 'funny', 'hilarious', 'humorous', 'کمدی', 'خنده دار'], aliases: ['comedy', 'funny', 'hilarious', 'humorous', 'joke', 'jokes', 'comic', 'satire', 'satirical', 'parody', 'spoof', 'farce', 'کمدی', 'خنده دار'] },
  { key: 'genre-drama', weight: 1.1, triggers: ['drama', 'dramatic', 'درام'], aliases: ['drama', 'dramatic', 'character study', 'personal struggle', 'family conflict', 'درام'] },
  { key: 'genre-romance', weight: 1.15, triggers: ['romance', 'romantic', 'love story', 'love stories', 'عاشقانه'], aliases: ['romance', 'romantic', 'love story', 'love stories', 'relationship', 'relationships', 'fall in love', 'falling in love', '恋愛', 'عاشقانه'] },
  { key: 'genre-action', weight: 1.2, triggers: ['action', 'action packed', 'fight', 'fighting', 'اکشن'], aliases: ['action', 'action packed', 'fight', 'fighting', 'combat', 'battle', 'battles', 'chase', 'chases', 'explosion', 'explosions', 'martial arts', 'اکشن'] },
  { key: 'genre-adventure', weight: 1.2, triggers: ['adventure', 'adventurous', 'ماجراجویی'], aliases: ['adventure', 'adventurous', 'expedition', 'exploration', 'explore', 'journey', 'quest', 'voyage', 'trek', 'unexplored', 'ماجراجویی'] },
  { key: 'genre-animation', weight: 1.15, triggers: ['animation', 'animated', 'cartoon', 'pixar', 'انیمیشن', 'پویانمایی'], aliases: ['animation', 'animated', 'cartoon', 'cartoons', 'computer animated', 'animated film', 'stop motion', 'pixar', 'anime', 'animes', 'انیمیشن', 'پویانمایی'] },
  { key: 'genre-family', weight: 1.1, triggers: ['family', 'family friendly', 'family movie', 'family film', 'for children', 'kids movie'], aliases: ['family', 'children', 'childrens', 'kids', 'young audience', 'all ages', 'family friendly'] },
  { key: 'genre-war', weight: 1.2, triggers: ['war movie', 'war film', 'war'], aliases: ['war', 'battlefield', 'soldier', 'soldiers', 'military', 'army', 'combat', 'frontline', 'invasion', 'occupation'] },
  { key: 'genre-western', weight: 1.1, triggers: ['western', 'wild west', 'cowboy'], aliases: ['western', 'wild west', 'cowboy', 'cowboys', 'gunslinger', 'frontier', 'saloon'] },
  { key: 'genre-musical', weight: 1.1, triggers: ['musical', 'music movie', 'song and dance'], aliases: ['musical', 'music', 'singing', 'song', 'songs', 'dance', 'dancing', 'choreography'] },
  { key: 'genre-sport', weight: 1.1, triggers: ['sports movie', 'sport film', 'sports drama'], aliases: ['sport', 'sports', 'athlete', 'athletes', 'team', 'tournament', 'championship', 'competition', 'coach', 'training', 'football', 'soccer', 'basketball', 'boxing', 'racing'] },
  { key: 'genre-documentary', weight: 1.15, triggers: ['documentary', 'true story', 'based on a true story', 'based on true events'], aliases: ['documentary', 'nonfiction', 'real events', 'true story', 'true events', 'based on real life', 'biographical'] },
  { key: 'genre-history', weight: 1.1, triggers: ['historical', 'period piece', 'history movie', 'based on history'], aliases: ['historical', 'history', 'period piece', 'historical drama', 'ancient', 'medieval', 'renaissance', 'victorian', 'century'] },

  { key: 'character-detective', weight: 1.25, triggers: ['detective', 'private investigator', 'police officer', 'investigator', 'inspector', 'کارآگاه'], aliases: ['detective', 'investigator', 'private investigator', 'police officer', 'inspector', 'sleuth', 'cop', 'policeman', 'policewoman', 'forensic', 'crime scene', 'کارآگاه'] },
  { key: 'character-spy', weight: 1.2, triggers: ['spy', 'secret agent', 'double agent', 'undercover agent'], aliases: ['spy', 'spies', 'secret agent', 'double agent', 'undercover', 'espionage', 'intelligence agency', 'assassin', 'hitman'] },
  { key: 'character-criminal', weight: 1.15, triggers: ['bank robber', 'robber', 'criminal mastermind', 'serial killer', 'killer'], aliases: ['bank robber', 'robber', 'criminal', 'mastermind', 'serial killer', 'murderer', 'killer', 'burglar', 'con artist', 'heist crew'] },
  { key: 'character-alien', weight: 1.2, triggers: ['alien', 'extraterrestrial', 'life from another planet', 'creature from space', 'بیگانه', 'فرازمینی'], aliases: ['alien', 'aliens', 'extraterrestrial', 'extraterrestrials', 'life form', 'lifeforms', 'invasion from space', 'otherworldly being', 'بیگانه', 'فرازمینی'] },
  { key: 'character-robot-ai', weight: 1.2, triggers: ['robot', 'android', 'artificial intelligence', 'a i', 'sentient machine', 'ربات', 'هوش مصنوعی'], aliases: ['robot', 'robots', 'android', 'androids', 'artificial intelligence', 'sentient machine', 'machine intelligence', 'cyborg', 'automaton', 'computer', 'ربات', 'هوش مصنوعی'] },
  { key: 'character-monster', weight: 1.2, triggers: ['monster', 'creature', 'giant beast'], aliases: ['monster', 'monsters', 'creature', 'creatures', 'beast', 'beasts', 'mutant', 'mutants', 'kaiju', 'giant animal'] },
  { key: 'character-ghost', weight: 1.2, triggers: ['ghost', 'spirit', 'haunting', 'haunted house'], aliases: ['ghost', 'ghosts', 'spirit', 'spirits', 'haunting', 'haunted house', 'afterlife', 'paranormal', 'supernatural presence'] },
  { key: 'character-vampire', weight: 1.2, triggers: ['vampire', 'vampires', 'bloodsucker'], aliases: ['vampire', 'vampires', 'bloodsucker', 'undead', 'fangs', 'vampiric'] },
  { key: 'character-zombie', weight: 1.2, triggers: ['zombie', 'zombies', 'living dead'], aliases: ['zombie', 'zombies', 'living dead', 'undead', 'infected', 'infection outbreak'] },
  { key: 'character-supernatural', weight: 1.15, triggers: ['witch', 'wizard', 'sorcerer', 'sorceress'], aliases: ['witch', 'witches', 'wizard', 'wizards', 'sorcerer', 'sorceress', 'warlock', 'spellcaster', 'magician', 'necromancer'] },
  { key: 'character-pirate', weight: 1.1, triggers: ['pirate', 'pirates', 'ship captain'], aliases: ['pirate', 'pirates', 'buccaneer', 'privateer', 'ship captain', 'treasure hunter', 'sailing crew'] },
  { key: 'character-doctor', weight: 1.1, triggers: ['doctor', 'physician', 'surgeon', 'nurse'], aliases: ['doctor', 'physician', 'surgeon', 'nurse', 'hospital', 'medical', 'medicine', 'patient', 'emergency room'] },
  { key: 'character-teacher', weight: 1.05, triggers: ['teacher', 'professor', 'schoolteacher'], aliases: ['teacher', 'professor', 'schoolteacher', 'student', 'classroom', 'school staff', 'mentor'] },
  { key: 'character-astronaut', weight: 1.15, triggers: ['astronaut', 'space traveler', 'cosmonaut'], aliases: ['astronaut', 'cosmonaut', 'space traveller', 'space traveler', 'space mission', 'space crew', 'mission control'] },
  { key: 'character-king', weight: 1.05, triggers: ['king', 'queen', 'royalty', 'prince', 'princess'], aliases: ['king', 'queen', 'royalty', 'prince', 'princess', 'monarch', 'throne', 'kingdom', 'royal family'] },
  { key: 'character-animal', weight: 1.1, triggers: ['animal', 'dog', 'cat', 'horse', 'pet'], aliases: ['animal', 'animals', 'dog', 'dogs', 'cat', 'cats', 'horse', 'horses', 'pet', 'pets', 'creature companion', 'talking animal'] },
  { key: 'character-clown', weight: 1.0, triggers: ['clown', 'circus performer'], aliases: ['clown', 'clowns', 'circus performer', 'jester', 'harlequin'] },

  { key: 'age-older-person', weight: 1.05, triggers: ['grandpa', 'grandfather', 'granddad', 'grandad', 'grandmother', 'grandma', 'elderly', 'elderly person', 'senior', 'senior citizen', 'old man', 'old woman', 'older man', 'older woman', 'retired', 'retired man', 'retired woman', 'pensioner', 'widower', 'widow', 'aged', 'پدربزرگ', 'مادربزرگ', 'پیرمرد', 'پیرزن'], aliases: ['grandpa', 'grandfather', 'granddad', 'grandad', 'grandma', 'grandmother', 'elderly', 'elder', 'older', 'old man', 'old woman', 'senior', 'retired', 'pensioner', 'widower', 'widow', 'aged', 'grandparent', 'grandparents', 'grandchild', 'grandchildren', 'grandson', 'grandsons', 'granddaughter', 'granddaughters', 'grandkid', 'grandkids', 'پدربزرگ', 'مادربزرگ', 'پیرمرد', 'پیرزن', 'سالمند'] },
  { key: 'age-young-person', weight: 1.05, triggers: ['son', 'daughter', 'boy', 'girl', 'child', 'kid', 'baby', 'toddler', 'infant', 'teenager', 'teen', 'teenage boy', 'teenage girl', 'young boy', 'young girl', 'youngster', 'grandson', 'granddaughter', 'grandchild', 'grandchildren', 'scout', 'explorer', 'کودک', 'بچه', 'پسر', 'دختر', 'نوجوان'], aliases: ['boy', 'girl', 'child', 'children', 'kid', 'kids', 'baby', 'babies', 'toddler', 'infant', 'grandchild', 'grandchildren', 'teenager', 'teenagers', 'teen', 'youngster', 'scout', 'explorer', 'youth', 'young person', 'young people', 'کودک', 'بچه', 'پسر', 'دختر', 'نوجوان'] },
  { key: 'relationship-parent-child', weight: 1.25, triggers: ['father and son', 'father and daughter', 'mother and son', 'mother and daughter', 'parent and child', 'parent child', 'father son relationship', 'mother daughter relationship'], aliases: ['parent child', 'father son', 'father daughter', 'mother child', 'mother daughter', 'family bond', 'parenting', 'raising a child', 'child custody'] },
  { key: 'relationship-friends', weight: 1.15, triggers: ['best friends', 'unlikely friends', 'two friends', 'friendship', 'become friends', 'bonds with'], aliases: ['friendship', 'friends', 'best friends', 'unlikely friends', 'companionship', 'buddy', 'buddies', 'sidekick', 'partners', 'unlikely pair', 'odd couple'] },
  { key: 'relationship-siblings', weight: 1.15, triggers: ['brothers', 'sisters', 'siblings', 'brother and sister', 'brothers and sisters', 'twin siblings'], aliases: ['brother', 'brothers', 'sister', 'sisters', 'siblings', 'twins', 'twin brother', 'twin sister', 'family'] },
  { key: 'relationship-couple', weight: 1.1, triggers: ['married couple', 'husband and wife', 'boyfriend and girlfriend', 'fall in love'], aliases: ['couple', 'married', 'marriage', 'husband', 'wife', 'boyfriend', 'girlfriend', 'fiance', 'fiancee', 'romance', 'love'] },
  { key: 'relationship-mentor', weight: 1.05, triggers: ['mentor and student', 'mentor student', 'teacher and student', 'master and apprentice'], aliases: ['mentor', 'mentorship', 'apprentice', 'student', 'master', 'protege', 'training'] },

  { key: 'plot-time-travel', weight: 1.3, triggers: ['time travel', 'time traveller', 'time traveler', 'travels through time', 'travel through time', 'traveling through time', 'travelling through time', 'go back in time', 'time loop', 'relive the same day', 'groundhog day', 'سفر در زمان'], aliases: ['time travel', 'time traveller', 'time traveler', 'time machine', 'time loop', 'temporal paradox', 'past and future', 'future and past', 'go back in time', 'repeating day', 'relive the same day', 'alternate timeline', 'time warp', 'سفر در زمان'] },
  { key: 'plot-survival', weight: 1.25, triggers: ['survival', 'trying to survive', 'struggle to survive', 'fight for survival', 'stranded', 'lost in the wilderness', 'بقا', 'زنده ماندن'], aliases: ['survival', 'survive', 'struggle to survive', 'fight for survival', 'stranded', 'isolated', 'alone', 'wilderness', 'endurance', 'last survivor', 'fight to stay alive', 'بقا', 'زنده ماندن'] },
  { key: 'plot-revenge', weight: 1.25, triggers: ['revenge', 'revenge story', 'vengeance', 'seeking revenge', 'out for revenge', 'انتقام'], aliases: ['revenge', 'vengeance', 'revenge plot', 'seeking revenge', 'avenge', 'avenging', 'payback', 'retribution', 'انتقام'] },
  { key: 'plot-rescue', weight: 1.2, triggers: ['rescue', 'save', 'saving', 'save someone', 'saving someone', 'rescue mission', 'save the world', 'save humanity', 'نجات'], aliases: ['rescue', 'rescue mission', 'save', 'saving', 'saved', 'protect', 'protection', 'mission to save', 'rescue operation', 'humanity', 'نجات'] },
  { key: 'plot-escape', weight: 1.2, triggers: ['escape', 'break out', 'prison break', 'escape from prison', 'on the run', 'فرار'], aliases: ['escape', 'break out', 'prison break', 'fugitive', 'on the run', 'pursuit', 'flee', 'run away', 'getaway', 'فرار'] },
  { key: 'plot-heist', weight: 1.2, triggers: ['heist', 'steal a', 'stealing', 'robbery', 'rob a bank'], aliases: ['heist', 'steal', 'stealing', 'stolen', 'robbery', 'robber', 'bank job', 'con', 'con artist', 'safecracker'] },
  { key: 'plot-investigation', weight: 1.15, triggers: ['investigation', 'investigate', 'investigates', 'investigated', 'investigating', 'solve a mystery', 'solve the crime', 'find out who', 'look into', 'examines', 'probe'], aliases: ['investigation', 'investigating', 'investigate', 'solve', 'solving', 'mystery', 'clue', 'evidence', 'uncover', 'discover the truth'] },
  { key: 'plot-journey', weight: 1.15, triggers: ['journey', 'road trip', 'long trip', 'cross country', 'quest', 'expedition', 'سفر'], aliases: ['journey', 'road trip', 'travel', 'travelling', 'traveling', 'quest', 'expedition', 'pilgrimage', 'voyage', 'cross country', 'adventure', 'سفر'] },
  { key: 'plot-apocalypse', weight: 1.25, triggers: ['apocalypse', 'post apocalyptic', 'end of the world', 'world ends', 'world ending', 'end times', 'آخرالزمان'], aliases: ['apocalypse', 'apocalyptic', 'post apocalyptic', 'end of the world', 'world ending', 'end times', 'collapse of civilization', 'societal collapse', 'dystopia', 'dystopian', 'آخرالزمان'] },
  { key: 'plot-disaster', weight: 1.2, triggers: ['natural disaster', 'disaster movie', 'catastrophe', 'pandemic', 'epidemic'], aliases: ['disaster', 'catastrophe', 'earthquake', 'tsunami', 'hurricane', 'tornado', 'flood', 'volcano', 'pandemic', 'epidemic', 'outbreak', 'plague'] },
  { key: 'plot-coming-of-age', weight: 1.1, triggers: ['coming of age', 'growing up', 'coming age'], aliases: ['coming of age', 'growing up', 'adolescence', 'teenage years', 'self discovery', 'coming into adulthood'] },
  { key: 'plot-memory', weight: 1.15, triggers: ['memory loss', 'lost memories', 'amnesia', 'cannot remember', 'cant remember', 'forgotten past', 'فراموشی'], aliases: ['memory loss', 'memories', 'amnesia', 'forget', 'forgotten', 'remember', 'recollection', 'identity', 'past', 'فراموشی'] },
  { key: 'plot-dream', weight: 1.05, triggers: ['dream', 'dreams', 'nightmare', 'nightmares', 'inside a dream', 'رویا', 'کابوس'], aliases: ['dream', 'dreams', 'nightmare', 'nightmares', 'dream world', 'subconscious', 'sleep', 'رویا', 'کابوس'] },
  { key: 'plot-trapped', weight: 1.1, triggers: ['trapped', 'stuck in', 'locked inside', 'cannot get out', 'cant get out'], aliases: ['trapped', 'imprisoned', 'confined', 'locked inside', 'sealed off', 'cannot escape', 'isolated'] },
  { key: 'plot-identity', weight: 1.05, triggers: ['identity swap', 'body swap', 'switch bodies', 'wrong identity', 'double life', 'secret identity'], aliases: ['identity swap', 'body swap', 'switch bodies', 'secret identity', 'double life', 'imposter', 'impersonation', 'disguise'] },
  { key: 'plot-redemption', weight: 1.1, triggers: ['redemption', 'redeem himself', 'second chance', 'seeking forgiveness'], aliases: ['redemption', 'redeem', 'second chance', 'forgiveness', 'atonement', 'reform', 'change for the better'] },
  { key: 'plot-found-family', weight: 1.1, triggers: ['found family', 'chosen family', 'makes a new family'], aliases: ['found family', 'chosen family', 'makes a new family', 'adopted family', 'unlikely family', 'community'] },

  { key: 'setting-outer-space', weight: 1.1, triggers: ['space', 'outer space', 'in space', 'another planet', 'alien planet', 'space station', 'spaceship', 'فضا', 'سیاره', 'سفینه'], aliases: ['outer space', 'space', 'planet', 'planets', 'alien planet', 'space station', 'spaceship', 'starship', 'galaxy', 'universe', 'astronaut', 'cosmic', 'فضا', 'سیاره', 'سفینه'] },
  { key: 'setting-future', weight: 1.05, triggers: ['in the future', 'far future', 'distant future', 'future world', 'آینده'], aliases: ['future', 'futuristic', 'dystopian future', 'advanced technology', 'cyberpunk', 'post human', 'آینده'] },
  { key: 'setting-past', weight: 1.0, triggers: ['in the past', 'ancient times', 'long ago', 'historical setting'], aliases: ['past', 'ancient', 'medieval', 'historical', 'period', 'century', 'old west'] },
  { key: 'setting-school', weight: 1.05, triggers: ['school', 'at school', 'in school', 'high school', 'boarding school', 'school setting', 'مدرسه'], aliases: ['school', 'high school', 'boarding school', 'classroom', 'campus', 'student', 'students', 'teacher', 'مدرسه'] },
  { key: 'setting-prison', weight: 1.1, triggers: ['prison', 'jail', 'in prison', 'inside prison', 'prison setting', 'زندان'], aliases: ['prison', 'jail', 'prisoner', 'inmate', 'cell', 'incarceration', 'detention', 'زندان'] },
  { key: 'setting-city', weight: 0.95, triggers: ['city', 'big city', 'large city', 'urban setting', 'in the city', 'شهر'], aliases: ['city', 'urban', 'metropolis', 'streets', 'downtown', 'skyscraper', 'شهر'] },
  { key: 'setting-small-town', weight: 1.05, triggers: ['small town', 'quiet town', 'village', 'rural town'], aliases: ['small town', 'quiet town', 'village', 'rural', 'countryside', 'isolated town'] },
  { key: 'setting-forest', weight: 1.0, triggers: ['forest', 'jungle', 'woods', 'woodland', 'in the forest', 'in a forest', 'جنگل'], aliases: ['forest', 'woods', 'woodland', 'jungle', 'wilderness', 'trees', 'rainforest', 'جنگل'] },
  { key: 'setting-ocean', weight: 1.0, triggers: ['sea', 'underwater', 'deep sea', 'ocean', 'on a ship', 'دریا', 'اقیانوس'], aliases: ['ocean', 'sea', 'underwater', 'submarine', 'ship', 'boat', 'island', 'marine', 'دریا', 'اقیانوس'] },
  { key: 'setting-desert', weight: 1.0, triggers: ['desert', 'in the desert', 'deserted land', 'arid wasteland', 'بیابان', 'کویر'], aliases: ['desert', 'wasteland', 'dunes', 'arid', 'desolate', 'بیابان', 'کویر'] },
  { key: 'setting-haunted-place', weight: 1.05, triggers: ['haunted house', 'haunted hotel', 'haunted mansion', 'abandoned house'], aliases: ['haunted house', 'haunted hotel', 'haunted mansion', 'abandoned house', 'old mansion', 'haunting'] },

  { key: 'mood-dark', weight: 0.8, triggers: ['dark', 'grim', 'gritty', 'bleak', 'تاریک'], aliases: ['dark', 'grim', 'gritty', 'bleak', 'disturbing', 'morbid', 'brutal', 'تاریک'] },
  { key: 'mood-emotional', weight: 0.85, triggers: ['emotional', 'heartwarming', 'heart breaking', 'heartbreaking', 'tearjerker', 'sad', 'احساسی', 'غم انگیز'], aliases: ['emotional', 'heartwarming', 'heart breaking', 'heartbreaking', 'tearjerker', 'sad', 'moving', 'touching', 'bittersweet', 'tragic', 'احساسی', 'غم انگیز'] },
  { key: 'mood-hopeful', weight: 0.8, triggers: ['hopeful', 'inspiring', 'uplifting', 'feel good', 'امیدبخش'], aliases: ['hopeful', 'inspiring', 'uplifting', 'feel good', 'optimistic', 'encouraging', 'positive', 'امیدبخش'] },
  { key: 'mood-romantic', weight: 0.8, triggers: ['romantic', 'sweet love story'], aliases: ['romantic', 'affection', 'intimate', 'tender', 'passionate'] },
  { key: 'mood-violent', weight: 0.7, triggers: ['violent', 'brutal', 'gory', 'bloody'], aliases: ['violent', 'brutal', 'gory', 'bloody', 'graphic'] },

  { key: 'object-block-world', weight: 1.0, triggers: ['block', 'blocks', 'voxel', 'voxels', 'cube', 'cubes', 'minecraft', 'مکعب', 'ماینکرفت'], aliases: ['block', 'blocks', 'voxel', 'voxels', 'cube', 'cubes', 'cubic', 'minecraft', 'crafting', 'mining', 'building', 'مکعب', 'ماینکرفت'] },
  { key: 'object-treasure', weight: 1.0, triggers: ['treasure', 'hidden treasure', 'buried treasure', 'treasure hunt'], aliases: ['treasure', 'treasure hunt', 'hidden treasure', 'buried treasure', 'gold', 'artifact', 'artefact', 'map', 'map to treasure'] },
  { key: 'object-magic', weight: 1.0, triggers: ['magical object', 'magic object', 'cursed object', 'magic item'], aliases: ['magic object', 'magical object', 'cursed object', 'artifact', 'amulet', 'ring', 'wand', 'relic', 'talisman'] },
];

// A specific relationship clue keeps a grandparent/grandchild story distinct
// from any story that merely pairs an older character with a child.
const GRANDPARENT_RELATIONSHIP: ConceptDefinition = {
  key: 'relationship-grandparent-grandchild',
  weight: 1.75,
  triggers: [],
  aliases: ['grandson', 'grandsons', 'granddaughter', 'granddaughters', 'grandchild', 'grandchildren', 'grandkid', 'grandkids'],
};

const GRANDPARENT_ROLE_TOKENS = new Set([
  'grandpa', 'grandfather', 'granddad', 'grandad', 'grandma', 'grandmother', 'grandparent',
]);
const GRANDPARENT_DESCENDANT_TOKENS = new Set([
  'son', 'daughter', 'grandson', 'granddaughter', 'grandchild', 'grandchildren', 'grandkid', 'grandkids',
]);

const STOP_WORDS = new Set((
  'a an the and or but if then than so because as at by for from in into of on onto to with without about after before during over under through across around against between among is are was were be been being am do does did have has had having can could will would should may might must it its this that these those there here who whom whose which what when where why how i me my mine we us our you your he him his she her hers they them their theirs someone somebody anyone anybody something anything someone s one movie movies film films flick picture cinema story stories tale kind type called named titled looking find searching remember remembered forget forgot forgotten another some any all many much more most very quite just really own his her their my as if than then too not no any without except excluding avoid minus please looking for about genre genres از به با در را و یا که این آن برای یک من تو او ما شما آنها هست است بود شد می های درباره روی تا اگر اما هم هر چه کجا چرا چگونه فیلم فیلمی داستان'
).split(' '));

const NEGATION_WORDS = new Set(['not', 'no', 'without', 'excluding', 'except', 'avoid', 'minus']);

function normalize(value: string) {
  return value
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[يى]/g, 'ی')
    .replace(/[ك]/g, 'ک')
    .replace(/[’']/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function singularForm(token: string) {
  if (token.length > 5 && token.endsWith('ies')) return token.slice(0, -3) + 'y';
  if (token.length > 5 && token.endsWith('oes')) return token.slice(0, -2);
  if (token.length > 5 && token.endsWith('ves')) return token.slice(0, -3) + 'f';
  if (token.length > 4 && token.endsWith('ing')) {
    const stem = token.slice(0, -3);
    return stem.length > 2 && stem.at(-1) === stem.at(-2) ? stem.slice(0, -1) : stem;
  }
  if (token.length > 4 && token.endsWith('ed')) return token.slice(0, -2);
  if (token.length > 4 && token.endsWith('es')) return token.slice(0, -2);
  if (token.length > 3 && token.endsWith('s') && !token.endsWith('ss')) return token.slice(0, -1);
  return token;
}

function tokenForms(token: string) {
  // Do not append English plural suffixes to Persian/Arabic-script words.
  if (/[\u0600-\u06FF]/u.test(token)) return [token];
  const forms = new Set([token, singularForm(token)]);
  if (token.length > 3 && !token.endsWith('s')) {
    forms.add(token + 's');
    if (token.endsWith('o')) forms.add(token + 'es');
  }
  if (token.endsWith('y') && token.length > 3) forms.add(token.slice(0, -1) + 'ies');
  return [...forms];
}

function levenshtein(left: string, right: string) {
  if (left === right) return 0;
  if (Math.abs(left.length - right.length) > 2) return 3;
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= right.length; j += 1) {
      current[j] = Math.min(
        current[j - 1] + 1,
        previous[j] + 1,
        previous[j - 1] + (left[i - 1] === right[j - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[right.length];
}

function phraseMatches(tokens: string[], phrase: string[]) {
  if (!phrase.length || phrase.length > tokens.length) return false;
  outer: for (let start = 0; start <= tokens.length - phrase.length; start += 1) {
    for (let offset = 0; offset < phrase.length; offset += 1) {
      if (!tokenForms(tokens[start + offset]).some((form) => tokenForms(phrase[offset]).includes(form))) continue outer;
    }
    return true;
  }
  return false;
}

function tokenIsNegated(tokens: string[], index: number) {
  const start = Math.max(0, index - 2);
  return tokens.slice(start, index).some((token) => NEGATION_WORDS.has(token));
}

function matchingConcepts(tokens: string[]) {
  const matches = new Map<string, { concept: ConceptDefinition; negated: boolean }>();
  const consumed = new Set<number>();

  // Prefer complete phrases ("time travel", "small town") before individual
  // words, so one phrase is treated as one clue instead of accidental pieces.
  const phraseCandidates = CONCEPTS
    .flatMap((concept) => concept.triggers
      .map((trigger) => ({ concept, phrase: normalize(trigger).split(' ') }))
      .filter((entry) => entry.phrase.length > 1))
    .sort((a, b) => b.phrase.length - a.phrase.length);

  for (const candidate of phraseCandidates) {
    for (let start = 0; start <= tokens.length - candidate.phrase.length; start += 1) {
      if (phraseMatches(tokens.slice(start, start + candidate.phrase.length), candidate.phrase)) {
        const negated = tokenIsNegated(tokens, start);
        matches.set(candidate.concept.key, { concept: candidate.concept, negated });
        for (let offset = 0; offset < candidate.phrase.length; offset += 1) consumed.add(start + offset);
      }
    }
  }

  const triggerIndex = new Map<string, ConceptDefinition[]>();
  for (const concept of CONCEPTS) {
    for (const trigger of concept.triggers) {
      const phrase = normalize(trigger).split(' ');
      if (phrase.length !== 1) continue;
      for (const form of tokenForms(phrase[0])) {
        const existing = triggerIndex.get(form) ?? [];
        if (!existing.some((item) => item.key === concept.key)) existing.push(concept);
        triggerIndex.set(form, existing);
      }
    }
  }

  tokens.forEach((token, index) => {
    if (consumed.has(index)) return;
    const exact = triggerIndex.get(token) ?? triggerIndex.get(singularForm(token));
    if (exact?.length === 1) {
      matches.set(exact[0].key, { concept: exact[0], negated: tokenIsNegated(tokens, index) });
      consumed.add(index);
    } else if (exact && exact.length > 1) {
      // An ambiguous word such as "magic" can describe genre or an object.
      // Keep it broad by merging its aliases under one neutral clue group.
      const aliases = [...new Set(exact.flatMap((item) => item.aliases))];
      matches.set('ambiguous:' + token, {
        concept: { key: 'ambiguous:' + token, weight: 0.95, triggers: [token], aliases },
        negated: tokenIsNegated(tokens, index),
      });
      consumed.add(index);
    }
  });

  // Correct only clear, single-concept near-matches. This handles ordinary
  // typos without silently rewriting ambiguous words into a different idea.
  tokens.forEach((token, index) => {
    if (consumed.has(index) || token.length < 5 || STOP_WORDS.has(token)) return;
    const best = new Map<string, { concept: ConceptDefinition; distance: number }>();
    for (const concept of CONCEPTS) {
      let distance = 3;
      for (const trigger of concept.triggers.filter((item) => !item.includes(' '))) {
        distance = Math.min(distance, levenshtein(token, trigger));
      }
      if (distance <= (token.length >= 8 ? 2 : 1)) best.set(concept.key, { concept, distance });
    }
    const candidates = [...best.values()].sort((a, b) => a.distance - b.distance);
    if (candidates.length && candidates[0].distance < (candidates[1]?.distance ?? 99)) {
      matches.set(candidates[0].concept.key, { concept: candidates[0].concept, negated: tokenIsNegated(tokens, index) });
      consumed.add(index);
    }
  });

  // When the user says "grandpa and son" (or a similar family pairing),
  // retain the explicit descendant relationship as its own clue. Exclude
  // son-in-law/daughter-in-law so those phrases are not mistaken for a
  // grandchild relationship.
  const grandparentIndexes = tokens.flatMap((token, index) =>
    GRANDPARENT_ROLE_TOKENS.has(singularForm(token)) ? [index] : []
  );
  const descendantIndexes = tokens.flatMap((token, index) => {
    const inLaw = (tokens[index + 1] === 'in' && tokens[index + 2] === 'law')
      || (tokens[index - 1] === 'in' && tokens[index + 1] === 'law');
    return GRANDPARENT_DESCENDANT_TOKENS.has(singularForm(token)) && !inLaw ? [index] : [];
  });

  if (grandparentIndexes.length && descendantIndexes.length) {
    const relationshipIsNegated = [...grandparentIndexes, ...descendantIndexes]
      .some((index) => tokenIsNegated(tokens, index));
    matches.set(GRANDPARENT_RELATIONSHIP.key, {
      concept: GRANDPARENT_RELATIONSHIP,
      negated: relationshipIsNegated,
    });
  }

  return { matches, consumed };
}

function expandAliasForms(alias: string) {
  const normalized = normalize(alias)
  if (!normalized) return []
  const words = normalized.split(' ')
  const variants = new Set([normalized])

  // PostgreSQL uses the "simple" dictionary alongside the English stemmer.
  // Emit small singular/plural variants so the same clue can match common
  // synopsis inflections without changing Persian words.
  words.forEach((word, index) => {
    for (const form of tokenForms(word)) {
      if (form === word) continue
      const expanded = [...words]
      expanded[index] = form
      variants.add(expanded.join(' '))
    }
  })

  return [...variants]
}

export function buildDetectiveSearchPlan(description: string): DetectiveSearchPlan {
  // Normalize common title abbreviations before both parsing and direct-title
  // lookup, so "Dr. Doom" and "Doctor Doom" produce the same search terms.
  const normalizedQuery = normalize(description).replace(/\bdr\b/g, 'doctor');
  const queryText = normalizedQuery.slice(0, 700);
  const tokens = normalizedQuery.split(' ').filter(Boolean);
  const { matches, consumed } = matchingConcepts(tokens);
  const positive = new Map<string, { aliases: string[]; weight: number }>();
  const excluded = new Map<string, { aliases: string[]; weight: number }>();

  // Very short catalogue titles ("Up", "It", etc.) can consist entirely of
  // ordinary stop words. Retain the complete one-word query for title lookup.
  if (tokens.length === 1 && STOP_WORDS.has(tokens[0])) {
    positive.set('literal-title:' + tokens[0], { aliases: [tokens[0]], weight: 2.0 });
  }

  for (const { concept, negated } of matches.values()) {
    const destination = negated ? excluded : positive;
    const aliases = destination.get(concept.key)?.aliases ?? [];
    // Include both synonyms and the phrase that activated the concept.
    // Phrase variants cover plural and common verb forms in the saved synopsis.
    const searchableAliases = concept.key === 'age-young-person'
      ? [...concept.aliases, ...concept.triggers.filter((trigger) => !['son', 'daughter'].includes(trigger))]
      : [...concept.aliases, ...concept.triggers]
    for (const alias of searchableAliases) {
      for (const normalizedAlias of expandAliasForms(alias)) {
        if (!aliases.includes(normalizedAlias)) aliases.push(normalizedAlias);
      }
    }
    destination.set(concept.key, { aliases, weight: concept.weight });
  }

  // Every remaining meaningful word remains a clue. This makes the parser
  // extensible beyond the hand-authored movie vocabulary.
  tokens.forEach((token, index) => {
    if (consumed.has(index) || STOP_WORDS.has(token) || NEGATION_WORDS.has(token) || token.length < 2) return;
    const key = 'term:' + singularForm(token);
    const destination = tokenIsNegated(tokens, index) ? excluded : positive;
    const aliases = destination.get(key)?.aliases ?? [];
    for (const form of tokenForms(token)) {
      if (!aliases.includes(form)) aliases.push(form);
    }
    destination.set(key, { aliases, weight: 1.0 });
  });

  const serialize = (entry: { aliases: string[] }) => entry.aliases.slice(0, 48).join('|');
  const positiveEntries = [...positive.values()];
  const negativeEntries = [...excluded.values()];
  return {
    queryText,
    queryGroups: positiveEntries.slice(0, 12).map(serialize),
    groupWeights: positiveEntries.slice(0, 12).map((entry) => entry.weight),
    excludedGroups: negativeEntries.slice(0, 8).map(serialize),
    conceptKeys: [...matches.values()].map(({ concept }) => concept.key),
  };
}
