export type PersonRole = 'actor' | 'director'

export type Person = {
  id: string
  first_name: string
  family_name: string
  profile_poster_url: string | null
  role: PersonRole
  created_at?: string
}

export function getPersonDisplayName(person: Pick<Person, 'first_name' | 'family_name'>) {
  return [person.first_name, person.family_name].filter(Boolean).join(' ')
}
