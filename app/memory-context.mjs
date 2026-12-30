// Only the active MARX agent may see approved notes. Other presets get no data.
export function installRecall(ctx, service) {
  ctx.systemPrompt.context({
    name: 'marx-study-notes', order: 180, required: true, interpolate: false,
    text: ({ session }) => {
      if (!session?.id) return ''
      const agent = ctx.agents.get(session.id)
      if (!agent || ctx.agentPresets.composedPreset(agent.ctx) !== 'gongdu') return ''
      return service.recall(session.id)
    }
  })
}
