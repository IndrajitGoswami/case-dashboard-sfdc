import { LightningElement, api, track, wire } from 'lwc';
import { NavigationMixin }  from 'lightning/navigation';
import { ShowToastEvent }   from 'lightning/platformShowToastEvent';
import getCaseDetail        from '@salesforce/apex/CaseDashboardController.getCaseDetail';
import getRelatedCases      from '@salesforce/apex/CaseDashboardController.getRelatedCases';
import escalateCase         from '@salesforce/apex/CaseDashboardController.escalateCase';
import increasePriority     from '@salesforce/apex/CaseDashboardController.increasePriority';

const STATUS_BADGE_MAP = {
    'New'        : 'status-badge status-new',
    'Open'       : 'status-badge status-open',
    'Working'    : 'status-badge status-working',
    'In Progress': 'status-badge status-in-progress',
    'Escalated'  : 'status-badge status-escalated',
    'Closed'     : 'status-badge status-closed',
    'Resolved'   : 'status-badge status-resolved',
    'On Hold'    : 'status-badge status-on-hold',
    'Pending'    : 'status-badge status-pending'
};

export default class CaseDetailPanel extends NavigationMixin(LightningElement) {

    @api
    get caseId() { return this._caseId; }
    set caseId(val) {
        this._caseId = val;
        if (val) this.fetchDetail();
    }

    @api
    get activeTab() { return this._activeTab || 'summary'; }
    set activeTab(val) { this._activeTab = val; }

    @track caseDetail     = {};
    @track relatedCases   = [];
    @track isLoading      = true;
    @track loadingRelated = false;

    _caseId    = null;
    _activeTab = 'summary';

    // ─── Data ─────────────────────────────────────────────────────────────────
    fetchDetail() {
        this.isLoading = true;
        getCaseDetail({ caseId: this._caseId })
            .then(detail => {
                this.caseDetail = detail;
                this.isLoading  = false;
                if (this._activeTab === 'account' && detail.accountId) {
                    this.fetchRelatedCases(detail.accountId);
                }
            })
            .catch(err => {
                this.isLoading = false;
                this.toast('Error', err.body?.message, 'error');
            });
    }

    fetchRelatedCases(accountId) {
        this.loadingRelated = true;
        getRelatedCases({ accountId, excludeCaseId: this._caseId })
            .then(cases => {
                this.relatedCases = cases.map(c => ({
                    ...c,
                    statusBadgeClass: STATUS_BADGE_MAP[c.status] || 'status-badge status-new'
                }));
                this.loadingRelated = false;
            })
            .catch(() => { this.loadingRelated = false; });
    }

    // ─── Computed ─────────────────────────────────────────────────────────────
    get panelTitle() {
        const map = { summary: 'Case Summary', account: 'Account Information', contact: 'Contact Details' };
        return map[this._activeTab] || 'Case Summary';
    }

    get isSummaryTab() { return this._activeTab === 'summary'; }
    get isAccountTab() { return this._activeTab === 'account'; }
    get isContactTab() { return this._activeTab === 'contact'; }

    get summaryTabClass() { return this.tabClass('summary'); }
    get accountTabClass() { return this.tabClass('account'); }
    get contactTabClass() { return this.tabClass('contact'); }

    tabClass(tab) {
        return `panel-tab${this._activeTab === tab ? ' active' : ''}`;
    }

    get elapsedLabel() {
        const h = Number(this.caseDetail?.elapsedHours) || 0;
        const d = Math.floor(h / 24);
        return d > 0 ? `${d}d ${h % 24}h` : `${h}h`;
    }

    get elapsedClass() {
        const h = Number(this.caseDetail?.elapsedHours) || 0;
        return h > 72 ? 'elapsed overdue' : 'elapsed';
    }

    get statusBadgeClass() {
        return STATUS_BADGE_MAP[this.caseDetail?.status] || 'status-badge status-new';
    }

    get priorityClass() {
        const p = (this.caseDetail?.priority || '').toLowerCase();
        return `priority-badge priority-${p}`;
    }

    get contactInitials() {
        const name = this.caseDetail?.contactName || '';
        const parts = name.trim().split(' ');
        return (parts[0]?.[0] + (parts[1]?.[0] || '')).toUpperCase();
    }

    get hasAccount()      { return !!this.caseDetail?.accountId; }
    get hasContact()      { return !!this.caseDetail?.contactId; }
    get noRelatedCases()  { return this.relatedCases.length === 0; }

    // ─── Tab Switch ───────────────────────────────────────────────────────────
    handleTabClick(e) {
        const tab = e.currentTarget.dataset.tab;
        this._activeTab = tab;
        if (tab === 'account' && this.caseDetail?.accountId && this.relatedCases.length === 0) {
            this.fetchRelatedCases(this.caseDetail.accountId);
        }
    }

    // ─── Panel Close ──────────────────────────────────────────────────────────
    handleClose() {
        this.dispatchEvent(new CustomEvent('close'));
    }

    // ─── Quick Actions ────────────────────────────────────────────────────────
    handleEscalate() {
        escalateCase({ caseId: this._caseId })
            .then(() => {
                this.toast('Success', 'Case escalated.', 'success');
                this.fetchDetail();
                this.dispatchEvent(new CustomEvent('refresh'));
            })
            .catch(err => this.toast('Error', err.body?.message, 'error'));
    }

    handleIncreasePriority() {
        increasePriority({ caseId: this._caseId })
            .then(() => {
                this.toast('Success', 'Priority increased.', 'success');
                this.fetchDetail();
                this.dispatchEvent(new CustomEvent('refresh'));
            })
            .catch(err => this.toast('Error', err.body?.message, 'error'));
    }

    handleReassign() {
        this[NavigationMixin.Navigate]({
            type      : 'standard__recordPage',
            attributes: { recordId: this._caseId, actionName: 'edit' }
        });
    }

    handleEmailAssignee() {
        this[NavigationMixin.Navigate]({
            type      : 'standard__quickAction',
            attributes: { apiName: 'Case.SendEmail' },
            state     : { recordId: this._caseId }
        });
    }

    handleScheduleMeeting() {
        this[NavigationMixin.Navigate]({
            type      : 'standard__objectPage',
            attributes: { objectApiName: 'Event', actionName: 'new' },
            state     : { defaultFieldValues: encodeURIComponent(`WhatId=${this._caseId}`) }
        });
    }

    handleOpenRecord(e) {
        e.preventDefault();
        this[NavigationMixin.Navigate]({
            type      : 'standard__recordPage',
            attributes: { recordId: e.currentTarget.dataset.id, actionName: 'view' }
        });
    }

    handleViewAccount() {
        if (this.caseDetail?.accountId) {
            this[NavigationMixin.Navigate]({
                type      : 'standard__recordPage',
                attributes: { recordId: this.caseDetail.accountId, actionName: 'view' }
            });
        }
    }

    handleViewContact() {
        if (this.caseDetail?.contactId) {
            this[NavigationMixin.Navigate]({
                type      : 'standard__recordPage',
                attributes: { recordId: this.caseDetail.contactId, actionName: 'view' }
            });
        }
    }

    // ─── Toast ────────────────────────────────────────────────────────────────
    toast(title, message, variant) {
        this.dispatchEvent(new ShowToastEvent({ title, message: message || '', variant }));
    }
}
