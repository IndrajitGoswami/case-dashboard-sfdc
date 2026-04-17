import { LightningElement, api, track } from 'lwc';
import { loadScript }              from 'lightning/platformResourceLoader';
import { ShowToastEvent }          from 'lightning/platformShowToastEvent';
import { NavigationMixin }         from 'lightning/navigation';
import getCases                    from '@salesforce/apex/CaseDashboardController.getCases';
import getCaseStats                from '@salesforce/apex/CaseDashboardController.getCaseStats';
import escalateCase                from '@salesforce/apex/CaseDashboardController.escalateCase';
import increasePriority            from '@salesforce/apex/CaseDashboardController.increasePriority';
import CHARTJS                     from '@salesforce/resourceUrl/chartjs';
import Id                          from '@salesforce/user/Id';

const STATUS_COLORS = {
    'New'      : '#4f8ef7',
    'Open'     : '#4f8ef7',
    'Working'  : '#f6993f',
    'In Progress': '#f6993f',
    'Escalated': '#e3342f',
    'Closed'   : '#38c172',
    'Resolved' : '#38c172',
    'Pending'  : '#9f7aea',
    'On Hold'  : '#9f7aea'
};

const AVATAR_COLORS = [
    '#4f8ef7','#38c172','#9f7aea','#f6993f',
    '#e3342f','#14b8a6','#f59e0b','#6366f1'
];

export default class CaseDashboard extends NavigationMixin(LightningElement) {

    // ─── Public Properties ────────────────────────────────────────────────────
    @api title = 'Case Dashboard';

    // ─── State ────────────────────────────────────────────────────────────────
    @track cases          = [];
    @track filteredCases  = [];
    @track rawStats       = [];
    @track isLoading      = true;
    @track hasError       = false;
    @track errorMessage   = '';
    @track showPanel      = false;
    @track selectedCaseId = null;
    @track activeTab      = 'summary';
    @track searchTerm     = '';
    @track statusFilter   = '';
    @track priorityFilter = '';

    chartJsLoaded  = false;
    chartInstance  = null;
    currentUserId  = Id;

    // ─── Options ──────────────────────────────────────────────────────────────
    statusOptions = [
        { label: 'All Statuses',  value: '' },
        { label: 'New',           value: 'New' },
        { label: 'Working',       value: 'Working' },
        { label: 'Escalated',     value: 'Escalated' },
        { label: 'Closed',        value: 'Closed' },
        { label: 'On Hold',       value: 'On Hold' }
    ];

    priorityOptions = [
        { label: 'All Priorities', value: '' },
        { label: 'High',           value: 'High' },
        { label: 'Medium',         value: 'Medium' },
        { label: 'Low',            value: 'Low' }
    ];

    // ─── Lifecycle ───────────────────────────────────────────────────────────
    connectedCallback() {
        this.loadData();
    }

    renderedCallback() {
        if (this.chartJsLoaded) return;
        loadScript(this, CHARTJS)
            .then(() => {
                this.chartJsLoaded = true;
                this.renderChart();
            })
            .catch(() => {
                // Chart.js unavailable — dashboard still functional without chart
            });
    }

    // ─── Data Loading ────────────────────────────────────────────────────────
    loadData() {
        this.isLoading = true;
        this.hasError  = false;

        const p1 = getCases({
            statusFilter  : this.statusFilter   || null,
            priorityFilter: this.priorityFilter || null,
            searchTerm    : this.searchTerm     || null
        });
        const p2 = getCaseStats();

        Promise.all([p1, p2])
            .then(([cases, stats]) => {
                this.rawStats      = stats;
                this.cases         = cases.map(c => this.enrichCase(c));
                this.filteredCases = this.applyClientFilters(this.cases);
                this.isLoading     = false;
                if (this.chartJsLoaded) this.renderChart();
            })
            .catch(err => {
                this.isLoading    = false;
                this.hasError     = true;
                this.errorMessage = err.body?.message || 'Failed to load cases.';
            });
    }

    // ─── Enrichment ──────────────────────────────────────────────────────────
    enrichCase(c) {
        const hours  = Number(c.elapsedHours) || 0;
        const days   = Math.floor(hours / 24);
        const remH   = hours % 24;
        const label  = days > 0 ? `${days}d ${remH}h` : `${hours}h`;
        const initials = this.getInitials(c.ownerName);
        const avatarColor = AVATAR_COLORS[
            (c.ownerName || '').charCodeAt(0) % AVATAR_COLORS.length
        ];

        return {
            ...c,
            elapsedLabel    : label,
            elapsedClass    : hours > 72 ? 'elapsed overdue' : 'elapsed',
            initials        : initials,
            avatarStyle     : `background-color:${avatarColor}`,
            priorityClass   : `priority-badge priority-${(c.priority || 'low').toLowerCase()}`,
            statusBadgeClass: `status-badge status-${(c.status || 'new').toLowerCase().replace(/\s+/g, '-')}`
        };
    }

    getInitials(name) {
        if (!name) return '?';
        const parts = name.trim().split(' ');
        return (parts[0][0] + (parts[1] ? parts[1][0] : '')).toUpperCase();
    }

    applyClientFilters(cases) {
        let result = [...cases];
        if (this.searchTerm) {
            const s = this.searchTerm.toLowerCase();
            result = result.filter(c =>
                (c.caseNumber || '').toLowerCase().includes(s) ||
                (c.subject    || '').toLowerCase().includes(s)
            );
        }
        return result;
    }

    // ─── Computed Properties ─────────────────────────────────────────────────
    get totalCount()  { return this.filteredCases.length; }
    get isEmpty()     { return !this.isLoading && this.filteredCases.length === 0; }

    get statsCards() {
        const byStatus = {};
        this.rawStats.forEach(s => { byStatus[s.status] = s.count; });
        const total      = Object.values(byStatus).reduce((a, b) => a + b, 0);
        const inProgress = (byStatus['Working'] || 0) + (byStatus['In Progress'] || 0);
        const escalated  = byStatus['Escalated'] || 0;
        const closed     = (byStatus['Closed'] || 0) + (byStatus['Resolved'] || 0);
        const pct        = v => total ? Math.round(v / total * 100) : 0;

        return [
            { key:'total',      label:'Total Cases',  value: total,      sub:`All open cases`,        cardClass:'stat-card' },
            { key:'inprogress', label:'In Progress',  value: inProgress, sub:`${pct(inProgress)}% of total`, cardClass:'stat-card orange' },
            { key:'escalated',  label:'Escalated',    value: escalated,  sub:'Needs attention',       cardClass:'stat-card red'    },
            { key:'closed',     label:'Closed',       value: closed,     sub:'Successfully resolved', cardClass:'stat-card green'  }
        ];
    }

    get chartLegend() {
        return this.rawStats.map(s => ({
            label   : `${s.status} (${s.count})`,
            dotStyle: `background-color:${STATUS_COLORS[s.status] || '#aaa'}`
        }));
    }

    // ─── Chart ───────────────────────────────────────────────────────────────
    renderChart() {
        const canvas = this.template.querySelector('.donut-canvas');
        if (!canvas || !window.Chart || !this.rawStats.length) return;

        if (this.chartInstance) {
            this.chartInstance.destroy();
            this.chartInstance = null;
        }

        const labels = this.rawStats.map(s => s.status);
        const data   = this.rawStats.map(s => s.count);
        const colors = labels.map(l => STATUS_COLORS[l] || '#aaa');

        // eslint-disable-next-line no-undef
        this.chartInstance = new Chart(canvas, {
            type: 'doughnut',
            data: {
                labels,
                datasets: [{
                    data,
                    backgroundColor: colors,
                    borderWidth    : 2,
                    borderColor    : '#fff'
                }]
            },
            options: {
                responsive           : true,
                maintainAspectRatio  : false,
                plugins: { legend: { display: false } },
                cutout: '65%'
            }
        });
    }

    // ─── Filter Handlers ─────────────────────────────────────────────────────
    handleSearch(e)        { this.searchTerm    = e.detail.value; }
    handleStatusFilter(e)  { this.statusFilter  = e.detail.value; }
    handlePriorityFilter(e){ this.priorityFilter = e.detail.value; }

    handleApplyFilters()   { this.loadData(); }
    handleClearFilters()   {
        this.searchTerm    = '';
        this.statusFilter  = '';
        this.priorityFilter = '';
        this.loadData();
    }

    qfEscalated() { this.statusFilter = 'Escalated'; this.priorityFilter = ''; this.loadData(); }
    qfMine()      {
        this.statusFilter  = '';
        this.priorityFilter = '';
        this.searchTerm    = '';
        this.loadData();
    }
    qfOverdue()   { this.statusFilter = ''; this.priorityFilter = 'High'; this.loadData(); }
    qfClosed()    { this.statusFilter = 'Closed'; this.priorityFilter = ''; this.loadData(); }

    // ─── Panel Handlers ──────────────────────────────────────────────────────
    handleOpenPanel(e) {
        this.selectedCaseId = e.currentTarget.dataset.id;
        this.activeTab      = e.currentTarget.dataset.tab || 'summary';
        this.showPanel      = true;
    }

    handleClosePanel() { this.showPanel = false; }

    // ─── Row Action ──────────────────────────────────────────────────────────
    handleRowAction(e) {
        const action = e.detail.value;
        const caseId = e.target.dataset.id;

        switch (action) {
            case 'escalate': this.doEscalate(caseId);       break;
            case 'priority': this.doIncreasePriority(caseId); break;
            case 'reassign': this.openRecord(caseId);        break;
            case 'email':    this.doEmailAssignee(caseId);   break;
            case 'meeting':  this.doScheduleMeeting(caseId); break;
            default: break;
        }
    }

    doEscalate(caseId) {
        escalateCase({ caseId })
            .then(() => { this.toast('Success', 'Case escalated successfully.', 'success'); this.loadData(); })
            .catch(err => this.toast('Error', err.body?.message, 'error'));
    }

    doIncreasePriority(caseId) {
        increasePriority({ caseId })
            .then(() => { this.toast('Success', 'Priority increased.', 'success'); this.loadData(); })
            .catch(err => this.toast('Error', err.body?.message, 'error'));
    }

    openRecord(caseId) {
        this[NavigationMixin.Navigate]({
            type      : 'standard__recordPage',
            attributes: { recordId: caseId, actionName: 'view' }
        });
    }

    handleOpenRecord(e) {
        e.preventDefault();
        this.openRecord(e.currentTarget.dataset.id);
    }

    doEmailAssignee(caseId) {
        this[NavigationMixin.Navigate]({
            type      : 'standard__quickAction',
            attributes: { apiName: 'Case.SendEmail' },
            state     : { recordId: caseId }
        });
    }

    doScheduleMeeting(caseId) {
        this[NavigationMixin.Navigate]({
            type      : 'standard__objectPage',
            attributes: { objectApiName: 'Event', actionName: 'new' },
            state     : { defaultFieldValues: encodeURIComponent(`WhatId=${caseId}`) }
        });
    }

    handleNewCase() {
        this[NavigationMixin.Navigate]({
            type      : 'standard__objectPage',
            attributes: { objectApiName: 'Case', actionName: 'new' }
        });
    }

    // ─── Toast ───────────────────────────────────────────────────────────────
    toast(title, message, variant) {
        this.dispatchEvent(new ShowToastEvent({ title, message: message || '', variant }));
    }
}
