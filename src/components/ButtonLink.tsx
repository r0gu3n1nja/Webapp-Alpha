import { Link } from 'react-router-dom';
import type { LinkProps } from 'react-router-dom';
import type { ButtonVariant } from './Button';
import styles from './Button.module.css';

/** A link that looks like a Button. */
export function ButtonLink({ variant = 'secondary', ...rest }: Omit<LinkProps, 'className'> & { variant?: ButtonVariant }) {
  return <Link className={`${styles.button} ${styles[variant]} ${styles.md}`} {...rest} />;
}
