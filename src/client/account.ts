import './account.css'
import { accountChanges, type Accounts } from '../core/account.ts'
import { btn, choice, el, icon, rpc } from './ui.ts'
import { manageUsage } from './connection.ts'
import { plate } from './media.ts'
import { allowSessionFile, chooseSessionFile } from '../standalone/device.ts'

export function accountPage(app: HTMLElement, top: HTMLElement) {
  document.title = 'ChatGPT account · Interastra'
  const lesson = () => void rpc('lesson')
  const go = choice(
    'play',
    __STANDALONE__ ? 'Open YouTube' : 'Local player',
    __STANDALONE__ ? lesson : () => location.assign('/'),
    'file',
  )
  top.append(go)
  const page = el('section', 'accountPage')
  const notice = el('p', 'accountNotice')
  notice.setAttribute('role', 'status')
  const content = el('div', 'accountContent')
  let outcome = new URLSearchParams(location.search).get('outcome')
  history.replaceState(null, '', __STANDALONE__ ? '/account.html' : '/account')
  page.append(notice, content)
  app.append(page)
  let busy = false
  const changes = __STANDALONE__ ? new BroadcastChannel(accountChanges) : null
  const apply = async (action: string, profile?: string, consent?: boolean) => {
    if (busy) return
    busy = true
    content.inert = true
    page.setAttribute('aria-busy', 'true')
    notice.textContent = ''
    try {
      if (__STANDALONE__ && action === 'unlock' && profile) await allowSessionFile(profile)
      const result =
        __STANDALONE__ && action === 'remember'
          ? await chooseSessionFile((selection) => rpc('account', { action, profile, selection }))
          : await rpc('account', { action, profile, consent })
      if (!result) return
      if (action === 'begin' && !result.competition) {
        if (__STANDALONE__ && result.started) return
        if (!/^[\w-]{43}$/.test(result.ticket)) throw Error('Could not start sign-in. Try again.')
        location.assign('/auth/launch?ticket=' + result.ticket)
        return
      }
      render(result)
      if (action !== 'read' || outcome === 'connected' || outcome === 'permission')
        changes?.postMessage('changed')
      if (result.unconfirmed)
        notice.textContent =
          'Signed out locally. Disconnect Interastra in ChatGPT settings to finish revoking access.'
      else if (action === 'signout')
        notice.textContent =
          profile === 'codex'
            ? 'Disconnected from Interastra. Codex is still signed in.'
            : 'Signed out of this connection.'
      else if (action === 'resume') notice.textContent = 'Ready to retry. No request has been sent.'
      else if (action === 'forget')
        notice.textContent =
          result.connection === 'plan'
            ? 'You’ll be signed out when Chrome closes. You can delete the encrypted file.'
            : 'Forgot this session on this device. You can delete the encrypted file.'
      else if (action === 'unlock' && result.connection === 'locked')
        notice.textContent = 'Chrome needs permission to open your session file.'
      else if (action === 'read') {
        if (outcome === 'declined') notice.textContent = 'Sign-in canceled. No new connection was added.'
        if (outcome === 'failed')
          notice.textContent = 'Sign-in could not be verified. Start again from this page.'
        if (outcome === 'busy') notice.textContent = 'Finish the current experiment, then sign in again.'
        if (outcome === 'connected' && result.connection === 'plan' && !result.paused)
          notice.textContent = __STANDALONE__
            ? ''
            : 'Connected. Return to your lesson and retry when you’re ready.'
        outcome = null
      }
    } catch (e) {
      if (__STANDALONE__ && action === 'unlock') {
        // A rejected renewal can end a session while the tab is busy.
        const latest = await rpc('account', { action: 'read' }).catch(() => null)
        if (latest) render(latest)
      }
      notice.textContent = (e as Error).message
      if (!content.childElementCount) content.append(btn('Retry', () => apply('read'), 'primary'))
    } finally {
      busy = false
      page.removeAttribute('aria-busy')
      content.inert = false
      if (action === 'remember' || action === 'forget')
        content.querySelector<HTMLButtonElement>('.deviceSwitch')?.focus({ preventScroll: true })
    }
  }
  const manage = () => choice('external', 'Manage usage', manageUsage, 'usageLink')
  const start = () => {
    const button = btn('Continue with ChatGPT', () => apply('begin'), 'continueChat')
    button.setAttribute('data-oai-siwc-button', '')
    if (!__CHATGPT_MARK__) return button
    const logo = el('img')
    logo.src = '/chatgpt-button-black-21.svg'
    logo.width = logo.height = 21
    logo.alt = ''
    button.prepend(logo)
    return button
  }
  function welcome() {
    const modal = el('dialog', 'planWelcome')
    const h = el('h2', '', 'You’re using your ChatGPT plan')
    h.id = 'welcomeTitle'
    modal.setAttribute('aria-labelledby', h.id)
    const done = btn('Got it', () => modal.close(), 'primary')
    modal.append(
      h,
      el(
        'p',
        '',
        'Eligible requests in Interastra use your ChatGPT plan. Review your limits and credit settings in ChatGPT.',
      ),
      manage(),
      done,
    )
    modal.onclose = () => {
      modal.remove()
      void apply('welcome')
    }
    app.append(modal)
    modal.showModal()
    done.focus()
  }
  function render(state: Accounts & { fromLesson?: boolean }) {
    const active = state.profiles.find((p) => p.active)
    const connected = state.connection === 'plan' || state.connection === 'codex'
    const device = __STANDALONE__ ? state.device : undefined
    const locked = device?.state === 'locked'
    const intro = el('div', 'accountIntro')
    const heading = el(
      'h1',
      '',
      connected
        ? 'ChatGPT account'
        : locked
          ? 'Welcome back'
          : state.connection === 'permission'
            ? 'Enable plan usage'
            : 'Sign in with ChatGPT',
    )
    if (!__STANDALONE__) intro.append(plate('orbit'))
    intro.append(heading)
    if (__STANDALONE__) {
      go.replaceChildren(icon('play'), state.fromLesson ? 'Return to lesson' : 'Open YouTube')
      go.hidden = connected && !state.paused
    }
    content.replaceChildren(intro)
    const ready = __STANDALONE__
      ? state.fromLesson
        ? 'Return to your lesson to create an experiment or retry your request.'
        : 'Pause a YouTube lesson and choose Make interactive beside the Like button.'
      : state.connection === 'codex'
        ? 'Interastra uses your existing ChatGPT sign-in through Codex on this Mac.'
        : 'New scenes, edits and concept searches use the account selected on this Mac.'
    const text = connected
      ? ready
      : locked
        ? 'Let Chrome open your encrypted session file to continue with your ChatGPT plan.'
        : state.connection === 'permission'
          ? 'You’re signed in. Allow Interastra to use your ChatGPT plan for new experiments and edits.'
          : __STANDALONE__
            ? 'Pause a YouTube lesson and turn the diagram on screen into an experiment with GPT‑6.3 Astra.'
            : 'Use your ChatGPT plan to turn lessons into interactive experiments with GPT‑6.3 Astra.'
    content.append(el('p', 'accountText', text))
    if (device?.state === 'unavailable')
      content.append(
        el(
          'p',
          'accountNotice',
          connected
            ? 'Your session file could not be updated. Save a new one to stay signed in.'
            : 'Your session file is missing or has changed. Sign in again to continue.',
        ),
      )
    if (device && locked) {
      content.append(
        btn('Resume session', () => apply('unlock', device.profile), 'primary resumeDevice'),
        el(
          'p',
          'accountHint',
          'If Chrome offers “Allow on every visit”, choose it only on a private device.',
        ),
      )
    }
    if (state.paused) {
      const pause = el('section', 'pausePlan')
      pause.append(
        el('strong', '', 'ChatGPT usage paused'),
        el('p', '', 'Check your limits. After they reset, resume here and retry your request.'),
        manage(),
        btn('Resume after reset', () => apply('resume')),
      )
      content.append(pause)
    }
    if (connected && !state.paused) {
      const status = el('div', 'activePlan')
      status.append(icon('tick'), 'Using ChatGPT plan', manage())
      content.append(status)
      if (__STANDALONE__)
        content.append(
          choice(
            'play',
            state.fromLesson ? 'Return to lesson' : 'Open YouTube',
            lesson,
            'primary goLesson',
          ),
        )
    }
    if (state.competition) {
      if (!connected) content.append(start())
      else if (!state.paused)
        content.append(
          choice(
            'play',
            'Open YouTube',
            () => location.assign('https://www.youtube.com/'),
            'primary goLesson',
          ),
        )
      content.append(
        el(
          'p',
          'accountHint',
          'New experiments use selected video frames and short audio clips. Your Codex sign-in stays on this Mac. Saved experiments open without a model call.',
        ),
      )
      return
    }
    const list = el('div', 'profileList')
    function row(label: string, hint: string, selected: boolean, buttons: HTMLButtonElement[]) {
      const r = el('div', 'profile')
      const desc = el('div', 'profileName')
      desc.append(el('strong', '', label), el('small', '', hint))
      if (selected) r.setAttribute('aria-current', 'true')
      const controls = el('div', 'profileButtons')
      controls.append(...buttons)
      r.append(desc, controls)
      list.append(r)
    }
    if (!__STANDALONE__ && state.codex) {
      const selected = state.connection === 'codex'
      row('Codex on this Mac', selected ? 'In use' : 'Available', selected, [
        selected
          ? btn('Disconnect', () => apply('signout', 'codex'))
          : btn('Use Codex', () => apply('select', 'codex')),
      ])
    }
    state.profiles.forEach((p, i) => {
      const buttons = []
      const name = 'Account ' + (i + 1)
      let hint = p.email ? name + ' · ' : ''
      if (locked && device?.profile === p.id) {
        hint += 'Session saved'
        buttons.push(
          btn('Sign in again', () => apply('begin', p.id)),
          btn('Forget session', () => apply('forget', p.id)),
        )
      } else if (p.state === 'signed-out') {
        hint += 'Signed out'
        buttons.push(
          btn(
            'Sign in',
            () => apply('begin', p.id),
            __STANDALONE__ && !connected && !locked ? 'primary' : '',
          ),
        )
      } else {
        if (p.state === 'permission') {
          hint += 'Plan access off'
          buttons.push(btn('Enable plan usage', () => apply('begin', p.id, true), 'primary'))
        } else {
          hint += p.active ? 'In use' : 'Available'
          buttons.push(
            p.active
              ? btn('Reconnect', () => apply('begin', p.id))
              : btn('Use account', () => apply('select', p.id)),
          )
        }
        buttons.push(btn('Sign out', () => apply('signout', p.id)))
      }
      row(p.email || name, hint, p.active, buttons)
    })
    if (list.childElementCount) {
      content.append(list)
      if (device && active?.id === device.profile && connected) {
        const on = device.state === 'saved'
        const section = el('div', 'devicePreference')
        const toggle = btn(
          'Stay signed in',
          () => apply(on ? 'forget' : 'remember', device.profile),
          'deviceSwitch',
        )
        toggle.setAttribute('role', 'switch')
        toggle.setAttribute('aria-checked', String(on))
        const hint = el(
          'p',
          'accountHint',
          on
            ? 'Keep the encrypted file in place. Chrome may ask to reopen it after a restart.'
            : 'Save one encrypted file in a private folder on this device. Anyone using this Chrome profile can use your plan.',
        )
        hint.id = 'sessionHint'
        toggle.setAttribute('aria-describedby', hint.id)
        section.append(toggle, hint)
        list.append(section)
      }
      const heading = el('h2', '', 'Connect another account')
      content.append(heading)
    }
    content.append(start())
    const details = el('p', 'accountHint', 'Requires an eligible ChatGPT Plus or Pro account. ')
    details.append(
      __STANDALONE__
        ? device?.state === 'saved' || locked
          ? 'Switching accounts turns off Stay signed in.'
          : connected && !device
            ? 'This session ends when Chrome closes.'
            : ''
        : connected || active
          ? 'Connecting switches the account used by every paired browser on this Mac.'
          : 'Your browsers share this Mac’s connection.',
    )
    content.append(details)
    const privacy = el('div', 'accountInfo')
    const usage = el('p', '', 'To use only your included allowance, keep credit use off in ')
    const settings = btn('ChatGPT usage settings', manageUsage)
    usage.append(settings, '.')
    privacy.append(
      usage,
      el(
        'p',
        '',
        __STANDALONE__
          ? 'Astra receives selected video frames, available captions and your requests. Saved experiments stay in this Chrome profile.'
          : 'Astra receives selected frames, short audio clips or a local transcript, and your requests. Reopening a saved scene uses no allowance.',
      ),
    )
    if (__STANDALONE__) {
      const clear = btn('Clear saved scenes', async () => {
        if (!confirm('Remove saved scenes and lesson indexes from this Chrome profile?')) return
        try {
          await rpc('clear')
          notice.textContent = 'Saved scenes and indexes cleared.'
        } catch (e) {
          notice.textContent = (e as Error).message
        }
      })
      const details = el('details', 'browserPrivacy')
      details.append(
        el('summary', '', 'Privacy and local storage'),
        el(
          'p',
          '',
          'Use only videos you have permission to analyze. Interastra keeps up to 100 experiments and indexes for 30 days, including a still frame with each saved scene. Reopening them uses no allowance. This profile remembers your account name for future sign-ins.',
        ),
        el(
          'p',
          '',
          'By default, closing Chrome signs you out. Stay signed in uses an encrypted file and a key kept in this Chrome profile. Signing out, switching accounts or turning it off removes the key. You can then delete the file.',
        ),
        clear,
      )
      privacy.append(details)
    }
    content.append(privacy)
    if (state.welcome && !app.querySelector('dialog[open]')) welcome()
  }
  // Re-read the public account summary in sibling tabs. No account details
  // or file references are ever placed on the broadcast channel.
  if (changes)
    changes.onmessage = () => {
      if (!busy && !app.querySelector('dialog[open]')) void apply('read')
    }
  void apply('read')
}
