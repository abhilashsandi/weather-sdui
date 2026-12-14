interface Props {
  persona: string;
  personas: { id: string; label: string; description: string }[];
}

/** A round badge with the persona's first letter, coloured per persona. Decorative: the name is always beside it. */
const Avatar = ({ persona, label }: { persona: string; label: string }) => (
  <span className={`avatar avatar-${persona}`} aria-hidden="true">
    {label[0]}
  </span>
);

/** One account menu per page, so a fixed id ties the button to its list. */
const MENU = 'persona-menu';

/**
 * The demo sign-in, as a small account menu: the avatar and name of who you are, and the
 * personas to switch to. It stands in for an identity provider's account menu.
 *
 * It needs no JavaScript. The list is a native popover: the browser opens it from the button,
 * and closes it on Escape or a click outside, giving focus back to the button. Each persona is a
 * button in a form that posts to this site's /api/auth/sign-in, which signs in through the BFF,
 * sets the httpOnly cookie and sends the browser back to the page it was on, drawn for that persona.
 */
export function PersonaMenu({ persona, personas }: Props) {
  const current = personas.find((option) => option.id === persona) ?? personas[0];
  if (!current) return null;
  return (
    <div className="persona-menu">
      <button type="button" className="persona-button" popoverTarget={MENU}>
        <Avatar persona={current.id} label={current.label} />
        <span className="visually-hidden">Signed in as </span>
        <span className="persona-name">{current.label}</span>
        <svg className="persona-chevron" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M4 6l4 4 4-4" />
        </svg>
      </button>
      <div id={MENU} popover="auto" className="persona-list">
        <form method="post" action="/api/auth/sign-in" aria-labelledby="persona-list-title">
          <p className="persona-list-title" id="persona-list-title">
            Signed in as
          </p>
          {personas.map((option) => (
            <button key={option.id} type="submit" name="persona" value={option.id} className="persona-option" aria-current={option.id === current.id ? 'true' : undefined}>
              <Avatar persona={option.id} label={option.label} />
              <span className="persona-option-text">
                <span className="persona-option-label">{option.label}</span>
                <span className="persona-option-description">{option.description}</span>
              </span>
              <svg className="persona-check" viewBox="0 0 16 16" aria-hidden="true">
                <path d="M3.5 8.5l3 3 6-6.5" />
              </svg>
            </button>
          ))}
        </form>
      </div>
    </div>
  );
}
