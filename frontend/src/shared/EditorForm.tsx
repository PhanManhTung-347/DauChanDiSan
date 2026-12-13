import { useAction } from './hooks'
import { Feedback } from './ui'

export type Field = {
  name: string; label: string; type?: 'text'|'number'|'date'|'textarea'|'select'|'time'|'url'
  options?: [string | number,string][]; value?: string|number|null; required?: boolean
  min?: number; max?: number; step?: string; maxLength?: number
}
export function EditorForm({ title, fields, save, button = 'Lưu', reset = false }: {
  title: string; fields: Field[]; save: (values: Record<string,string>) => Promise<void>; button?: string; reset?: boolean
}) {
  const action = useAction()
  return <form className="surface form-stack block" onSubmit={e => {
    e.preventDefault()
    const form = e.currentTarget
    const values = Object.fromEntries(Array.from(new FormData(form), ([k,v]) => [k,String(v).trim()]))
    void action.run(async () => { await save(values); if (reset) form.reset() })
  }}>
    <h3>{title}</h3>
    {fields.map(f => <label key={f.name}>{f.label}
      {f.options ? <select name={f.name} defaultValue={f.value ?? ''} required={f.required}>
        <option value="">Chọn</option>{f.options.map(([v,t]) => <option key={v} value={v}>{t}</option>)}</select>
      : f.type === 'textarea' ? <textarea name={f.name} defaultValue={f.value ?? ''} required={f.required} maxLength={f.maxLength}/>
      : <input name={f.name} type={f.type ?? 'text'} defaultValue={f.value ?? ''} required={f.required}
        min={f.min} max={f.max} step={f.step} maxLength={f.maxLength}/>}
    </label>)}
    <button className="button primary" disabled={action.busy}>{button}</button>
    <Feedback error={action.error} message={action.message}/>
  </form>
}
