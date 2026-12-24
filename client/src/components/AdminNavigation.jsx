import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { actLogout } from '../redux/actions/user';
import logo from '../assets/images/logo.png';

const managementLinks = [
    { to: '/tricks', label: 'ניהול קסמים' },
    { to: '/calendar', label: 'יומן אירועים' },
    { to: '/quotes', label: 'הצעות מחיר' },
    { to: '/uploadfiles', label: 'העלאת קבצים' },
];

export default function AdminNavigation() {
    const dispatch = useDispatch();
    const location = useLocation();
    const [expanded, setExpanded] = useState(false);
    useEffect(() => setExpanded(false), [location.pathname]);

    return (
        <nav className="admin-nav" dir="rtl" aria-label="ניווט ניהול פיירמנטש">
            <div className="admin-nav__top">
                <Link to="/" className="admin-nav__identity" onClick={() => setExpanded(false)}>
                    <img src={logo} alt="פיירמנטש" />
                    <span>מערכת ניהול</span>
                </Link>
                <div className="admin-nav__public">
                    <Link to="/">בית</Link>
                    <Link to="/galery">גלריה</Link>
                    <Link to="/videos">סרטונים</Link>
                    <Link to="/recommends">המלצות</Link>
                </div>
                <div className="admin-nav__account">
                    <button type="button" className="admin-nav__toggle" aria-expanded={expanded}
                        aria-controls="admin-navigation-links" onClick={() => setExpanded(value => !value)}>
                        <span aria-hidden="true">☰</span> תפריט
                    </button>
                    <Link to="/" className="admin-nav__logout" onClick={() => dispatch(actLogout())}>התנתק</Link>
                </div>
            </div>
            <div id="admin-navigation-links" className={'admin-nav__links' + (expanded ? ' is-expanded' : '')}>
                {managementLinks.map(link => (
                    <NavLink key={link.to} to={link.to} onClick={() => setExpanded(false)} className={({ isActive }) =>
                        'admin-nav__link' + (isActive ? ' is-active' : '')}>
                        {link.label}
                    </NavLink>
                ))}
                <a className="admin-nav__link" href="/api/operations/dashboard">ניהול תוכן רב־מג</a>
                <div className="admin-nav__mobile-public">
                    <Link to="/">בית</Link>
                    <Link to="/galery">גלריה</Link>
                    <Link to="/videos">סרטונים</Link>
                    <Link to="/recommends">המלצות</Link>
                </div>
            </div>
        </nav>
    );
}
