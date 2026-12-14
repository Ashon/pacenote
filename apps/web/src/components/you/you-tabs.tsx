import { Segmented } from '@/components/ui/segmented'
import { useText } from '@/lib/i18n'
import { go } from '@/lib/utils'
import { text } from './you-page.text'

/**
 * Areas | Skills at the top of the page: where you contribute, and the skills
 * your AI tools use there
 */
export function YouTabs({ value }: { value: 'areas' | 'skills' }) {
  const t = useText(text)
  return (
    <Segmented
      label={t.tabs}
      value={value}
      options={[
        { value: 'areas', label: t.areasTab },
        { value: 'skills', label: t.skillsTab },
      ]}
      onChange={(next) => go(next === 'skills' ? '#/you/skills' : '#/you')}
      className="w-fit"
    />
  )
}
