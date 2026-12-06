// Checks that the terminal surface takes colored spans and a bordered box, the two things the panel draws.
import { testRender } from '@opentui/solid'

const setup = await testRender(
  () => (
    <box border borderStyle="rounded" borderColor="#5d6066" title=" lot-map " paddingLeft={1} paddingRight={1} flexDirection="column">
      <text>
        <span {...{ fg: '#ff8849' }}>orange</span>
        <span {...{ fg: '#5fb56d' }}> green</span>
      </text>
      <text fg="#c2bdaf">muted</text>
    </box>
  ),
  { width: 32, height: 8 },
)

const frame = setup.captureSpans()
for (const line of frame.lines) {
  const spans = line.spans.filter(s => s.text.trim() !== '')
  if (spans.length > 0) console.log(spans.map(s => `${JSON.stringify(s.text)} fg=${JSON.stringify(s.fg)}`).join(' | '))
}
await setup.dispose()
