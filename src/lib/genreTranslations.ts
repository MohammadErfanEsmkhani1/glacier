const builtinGenreTranslations: Record<string, string> = {
  action: 'اکشن',
  'action & adventure': 'اکشن و ماجراجویی',
  adventure: 'ماجراجویی',
  animation: 'انیمیشن',
  anime: 'انیمه',
  biography: 'زندگی‌نامه',
  comedy: 'کمدی',
  crime: 'جنایی',
  documentary: 'مستند',
  drama: 'درام',
  'drama television series': 'مجموعه تلویزیونی درام',
  family: 'خانوادگی',
  fantasy: 'فانتزی',
  'film-noir': 'نوآر',
  'film noir': 'نوآر',
  history: 'تاریخی',
  historical: 'تاریخی',
  horror: 'ترسناک',
  music: 'موسیقی',
  musical: 'موزیکال',
  mystery: 'معمایی',
  romance: 'عاشقانه',
  'romantic comedy': 'کمدی عاشقانه',
  'rom-com': 'کمدی عاشقانه',
  'sci-fi': 'علمی‌تخیلی',
  'sci fi': 'علمی‌تخیلی',
  'science fiction': 'علمی‌تخیلی',
  'science-fiction': 'علمی‌تخیلی',
  sport: 'ورزشی',
  sports: 'ورزشی',
  thriller: 'دلهره‌آور',
  'thriller television series': 'مجموعه تلویزیونی دلهره‌آور',
  'black comedy': 'کمدی سیاه',
  'black comedy television series': 'مجموعه تلویزیونی کمدی سیاه',
  'contemporary western film': 'فیلم وسترن معاصر',
  'western film': 'فیلم وسترن',
  'television series': 'مجموعه تلویزیونی',
  'tv series': 'مجموعه تلویزیونی',
  war: 'جنگی',
  western: 'وسترن',
  short: 'کوتاه',
  reality: 'واقع‌نما',
  'reality-tv': 'تلویزیون واقع‌نما',
  'game-show': 'مسابقه تلویزیونی',
  'talk-show': 'برنامه گفت‌وگو',
  news: 'خبری',
  'tv movie': 'فیلم تلویزیونی',
  'tv-movie': 'فیلم تلویزیونی',
  superhero: 'ابرقهرمانی',
  psychological: 'روان‌شناختی',
  political: 'سیاسی',
  disaster: 'فاجعه',
  'coming of age': 'بلوغ و رشد',
  'coming-of-age': 'بلوغ و رشد',
  noir: 'نوآر',
  'war & politics': 'جنگ و سیاست',
}

const genreDelimiters = /([,،;|\/·]+)/

export function translateGenreLabels(
  value: string,
  persianValue = '',
  locale: 'en' | 'fa' = 'en',
  fallbackTranslations: Record<string, string> = {},
) {
  if (locale !== 'fa') return value
  const source = value.trim() ? value : persianValue
  if (!source.trim()) return value

  const adminLabels = persianValue.split(/[,،;|\/·]+/).map((label) => label.trim())
  let genreIndex = 0

  return source.split(genreDelimiters).map((part) => {
    if (/^[,،;|\/·]+$/.test(part)) return part.replace(/,/g, '،')
    const label = part.trim()
    if (!label) return part

    const index = genreIndex++
    const normalized = label.normalize('NFKC').toLocaleLowerCase()
    const builtIn = builtinGenreTranslations[normalized] ?? fallbackTranslations[label]
    const adminGenre = adminLabels[index]
    const translated = builtIn || adminGenre || label
    return part.replace(label, translated)
  }).join('')
}
