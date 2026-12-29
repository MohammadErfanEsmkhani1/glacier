import assert from 'node:assert/strict'
import test from 'node:test'
import { translateGenreLabels } from '../src/lib/genreTranslations.ts'

const adminLabels = { Drama: 'درامِ سفارشی' }

test('built-in Persian translations take priority over admin labels', () => {
  assert.equal(translateGenreLabels('Drama', 'درامِ سفارشی', 'fa', adminLabels), 'درام')
})

test('admin Persian genre is used when no built-in translation exists', () => {
  assert.equal(translateGenreLabels('Experimental microgenre', 'ژانر آزمایشی', 'fa'), 'ژانر آزمایشی')
})

test('English genre is the final fallback', () => {
  assert.equal(translateGenreLabels('Experimental microgenre', '', 'fa'), 'Experimental microgenre')
})

test('each custom genre follows its corresponding English genre', () => {
  assert.equal(
    translateGenreLabels('Drama · Experimental microgenre', 'ژانر درام · ژانر آزمایشی', 'fa'),
    'درام · ژانر آزمایشی',
  )
})

test('known Wikipedia genre phrases have built-in Persian labels', () => {
  assert.equal(
    translateGenreLabels('drama television series · thriller television series · black comedy television series · contemporary Western film', '', 'fa'),
    'مجموعه تلویزیونی درام · مجموعه تلویزیونی دلهره‌آور · مجموعه تلویزیونی کمدی سیاه · فیلم وسترن معاصر',
  )
})

test('English mode is left unchanged', () => {
  assert.equal(translateGenreLabels('Drama · Experimental microgenre', 'ژانر فارسی', 'en'), 'Drama · Experimental microgenre')
})
