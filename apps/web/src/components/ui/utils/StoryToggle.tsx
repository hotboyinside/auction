import { useState, type ReactNode } from 'react'

type StoryToggleProps = {
  isEnabled: boolean
  onChange: (isActive: boolean) => void
  children: (
    isActive: boolean,
    update: (isActive: boolean) => void,
  ) => ReactNode
}

// В Vitest нет панели Controls, которая перерисует историю после updateArgs.
export function StoryToggle({
  isEnabled,
  onChange,
  children,
}: StoryToggleProps) {
  const [state, setState] = useState({ isEnabled, isActive: isEnabled })

  if (state.isEnabled !== isEnabled) {
    setState({ isEnabled, isActive: isEnabled })
  }

  function update(isActive: boolean) {
    setState({ isEnabled, isActive })
    onChange(isActive)
  }

  return children(state.isActive, update)
}
