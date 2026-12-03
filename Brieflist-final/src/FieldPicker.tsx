import { FIELD_LABEL, FIELD_ORDER, selected, type FieldKey, type FieldSet } from './lib/fields'

// 복사·내보내기에 넣을 항목을 고르는 토글 칩. 마지막 하나는 끌 수 없다(아무것도 복사되지 않는 상태 방지).
export default function FieldPicker({ label, value, onToggle }: { label: string; value: FieldSet; onToggle: (k: FieldKey) => void }) {
  const only = selected(value).length === 1
  return (
    <div className="fieldpicker" role="group" aria-label={label}>
      <span className="muted small">{label}</span>
      {FIELD_ORDER.map((k) => {
        const on = value[k]
        return (
          <button key={k} type="button" className={`chipbtn${on ? ' on' : ''}`} aria-pressed={on}
            disabled={on && only} title={on && only ? '최소 한 개는 선택해야 합니다' : undefined} onClick={() => onToggle(k)}>
            {on ? '✓ ' : ''}{FIELD_LABEL[k]}
          </button>
        )
      })}
    </div>
  )
}
