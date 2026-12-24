import React, { useState, useEffect, useRef } from 'react';
import { Container, Table, Button, Badge, Spinner, Form, Alert } from 'react-bootstrap';
import { getTricks } from '../api/trick';
import TrickModal from './TrickModal';
import { TRICK_BRANDS, BRAND_FILTERS, brandDefaults } from './trickBrands';
import '../css/tricks-admin.scss';

const TricksList = () => {
    const [tricks, setTricks] = useState([]);
    const [loading, setLoading] = useState(true);
    const [showModal, setShowModal] = useState(false);
    const [selectedTrick, setSelectedTrick] = useState(null);
    const [error, setError] = useState('');
    const requestSequence = useRef(0);

    // Filters
    const [levelFilter, setLevelFilter] = useState('');
    const [brandFilter, setBrandFilter] = useState('');
    const [statusFilter, setStatusFilter] = useState('');
    const [activeFilter, setActiveFilter] = useState('true');

    useEffect(() => {
        fetchTricks();
        return () => { requestSequence.current++; };
    }, [levelFilter, statusFilter, activeFilter, brandFilter]);

    const fetchTricks = async () => {
        const sequence = ++requestSequence.current;
        try {
            setLoading(true);
            setError('');
            const params = {};
            if (brandFilter) params.brand = brandFilter;
            if (levelFilter) params.level = levelFilter;
            if (statusFilter) params.status = statusFilter;
            if (activeFilter !== '') params.isActive = activeFilter;

            const fetchedTricks = await getTricks(params);
            if (sequence === requestSequence.current) setTricks(fetchedTricks);
        } catch (error) {
            if (sequence === requestSequence.current) setError('לא ניתן לטעון את הקסמים. נסה שוב.');
        } finally {
            if (sequence === requestSequence.current) setLoading(false);
        }
    };

    const handleCreate = () => {
        setSelectedTrick(null);
        setShowModal(true);
    };

    const handleEdit = (trick) => {
        setSelectedTrick(trick);
        setShowModal(true);
    };

    const translateLevel = (level) => {
        const map = {
            adults: 'מבוגרים',
            kids: 'ילדים',
            kindergarten: 'גנים / פעוטות',
            mixed: 'מעורב'
        };
        return map[level] || level;
    };

    const translateStatus = (status) => {
        const map = {
            ready: 'מוכן',
            planning: 'בתכנון',
            building: 'בבנייה',
            idea: 'רעיון בלבד'
        };
        return map[status] || status;
    };

    const getStatusVariant = (status) => {
        switch (status) {
            case 'ready': return 'success';
            case 'planning': return 'warning';
            case 'building': return 'info';
            case 'idea': return 'secondary';
            default: return 'primary';
        }
    };

    return (
        <Container fluid className="tricks-admin" dir="rtl">
            <div className="tricks-heading">
                <div>
                    <h2>ניהול קסמים</h2>
                    {!loading && !error && <span className="tricks-count">{tricks.length} קסמים</span>}
                </div>
                <Button variant="primary" onClick={handleCreate}>+ הוסף קסם חדש</Button>
            </div>
            <div className="tricks-filters">
                <Form.Group>
                    <Form.Label htmlFor="brand-filter">מותג</Form.Label>
                    <Form.Select id="brand-filter" value={brandFilter} onChange={e => setBrandFilter(e.target.value)}>
                        {BRAND_FILTERS.map(brand => <option key={brand.id} value={brand.id}>{brand.label}</option>)}
                    </Form.Select>
                </Form.Group>
                <Form.Group>
                    <Form.Label htmlFor="active-filter">פעילות</Form.Label>
                    <Form.Select id="active-filter" value={activeFilter} onChange={e => setActiveFilter(e.target.value)}>
                        <option value="">כל הקסמים</option>
                        <option value="true">פעילים בלבד</option>
                        <option value="false">בארכיון</option>
                    </Form.Select>
                </Form.Group>
                <Form.Group>
                    <Form.Label htmlFor="level-filter">קהל יעד</Form.Label>
                    <Form.Select id="level-filter" value={levelFilter} onChange={e => setLevelFilter(e.target.value)}>
                        <option value="">כל הקהלים</option>
                        <option value="adults">מבוגרים</option>
                        <option value="kids">ילדים</option>
                        <option value="kindergarten">גנים</option>
                        <option value="mixed">מעורב</option>
                    </Form.Select>
                </Form.Group>
                <Form.Group>
                    <Form.Label htmlFor="status-filter">סטטוס</Form.Label>
                    <Form.Select id="status-filter" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
                        <option value="">כל הסטטוסים</option>
                        <option value="ready">מוכן</option>
                        <option value="planning">בתכנון</option>
                        <option value="building">בבנייה</option>
                        <option value="idea">רעיון</option>
                    </Form.Select>
                </Form.Group>
            </div>
            {error && <Alert variant="danger">{error} <Button variant="link" onClick={fetchTricks}>נסה שוב</Button></Alert>}

            {loading ? (
                <div className="text-center my-5"><Spinner animation="border" /></div>
            ) : !error && (
                <Table hover responsive className="tricks-table">
                    <thead>
                        <tr>
                            <th>שם הקסם</th>
                            <th>מותגים</th>
                            <th>קהל יעד</th>
                            <th>משך הזמן (דקות)</th>
                            <th>רמת אנרגיה (1-5)</th>
                            <th>סטטוס</th>
                            <th>פעיל</th>
                            <th>פעולות</th>
                        </tr>
                    </thead>
                    <tbody>
                        {tricks.length > 0 ? tricks.map(trick => (
                            <tr key={trick._id} style={{ opacity: trick.isActive ? 1 : 0.6 }}>
                                <td className="tricks-title">{trick.title}</td>
                                <td>
                                    <div className="trick-brand-list">
                                        {TRICK_BRANDS.filter(brand => (trick.brands || []).includes(brand.id)).map(brand =>
                                            <span key={brand.id} className={'trick-brand trick-brand--' + brand.id}>{brand.label}</span>
                                        )}
                                        {!(trick.brands || []).length && <span className="trick-brand trick-brand--unassigned">ללא שיוך</span>}
                                    </div>
                                </td>
                                <td>{translateLevel(trick.level)}</td>
                                <td>{trick.durationMinutes}</td>
                                <td>{trick.energyLevel}</td>
                                <td>
                                    <Badge bg={getStatusVariant(trick.status)}>
                                        {translateStatus(trick.status)}
                                    </Badge>
                                </td>
                                <td>{trick.isActive ? 'כן' : 'לא'}</td>
                                <td>
                                    <Button variant="outline-primary" size="sm" onClick={() => handleEdit(trick)}>
                                        ערוך
                                    </Button>
                                </td>
                            </tr>
                        )) : (
                            <tr>
                                <td colSpan="8" className="text-center">לא נמצאו קסמים</td>
                            </tr>
                        )}
                    </tbody>
                </Table>
            )}

            {showModal && (
                <TrickModal
                    show={showModal}
                    onHide={() => setShowModal(false)}
                    trick={selectedTrick}
                    initialBrands={brandDefaults(brandFilter)}
                    onSave={() => {
                        setShowModal(false);
                        fetchTricks();
                    }}
                />
            )}
        </Container>
    );
};

export default TricksList;

