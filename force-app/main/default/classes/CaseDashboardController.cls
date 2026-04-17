public with sharing class CaseDashboardController {

    // ─── Case List ────────────────────────────────────────────────────────────

    @AuraEnabled(cacheable=true)
    public static List<CaseWrapper> getCases(
        String statusFilter,
        String priorityFilter,
        String searchTerm
    ) {
        String baseQuery =
            'SELECT Id, CaseNumber, Subject, Status, Priority, ' +
            '       OwnerId, Owner.Name, ' +
            '       AccountId, Account.Name, ' +
            '       ContactId, Contact.Name, ' +
            '       CreatedDate ' +
            'FROM Case';

        List<String> conditions = new List<String>();

        if (String.isNotBlank(statusFilter)) {
            conditions.add('Status = :statusFilter');
        }
        if (String.isNotBlank(priorityFilter)) {
            conditions.add('Priority = :priorityFilter');
        }
        if (String.isNotBlank(searchTerm)) {
            String likeVal = '%' + String.escapeSingleQuotes(searchTerm) + '%';
            conditions.add(
                '(CaseNumber LIKE \'' + likeVal + '\' OR Subject LIKE \'' + likeVal + '\')'
            );
        }

        if (!conditions.isEmpty()) {
            baseQuery += ' WHERE ' + String.join(conditions, ' AND ');
        }
        baseQuery += ' ORDER BY CreatedDate DESC LIMIT 200';

        List<Case> cases = Database.query(baseQuery);
        List<CaseWrapper> result = new List<CaseWrapper>();
        for (Case c : cases) {
            result.add(new CaseWrapper(c));
        }
        return result;
    }

    // ─── Stats by Status ─────────────────────────────────────────────────────

    @AuraEnabled(cacheable=true)
    public static List<StatusCount> getCaseStats() {
        List<StatusCount> stats = new List<StatusCount>();
        for (AggregateResult ar : [
            SELECT Status, COUNT(Id) cnt
            FROM Case
            GROUP BY Status
            ORDER BY Status
        ]) {
            stats.add(new StatusCount(
                (String) ar.get('Status'),
                (Integer) ar.get('cnt')
            ));
        }
        return stats;
    }

    // ─── Case Detail ─────────────────────────────────────────────────────────

    @AuraEnabled(cacheable=true)
    public static CaseDetailWrapper getCaseDetail(Id caseId) {
        Case c = [
            SELECT Id, CaseNumber, Subject, Status, Priority, Description,
                   OwnerId, Owner.Name,
                   AccountId, Account.Name, Account.Industry, Account.Phone,
                   Account.Website, Account.AnnualRevenue,
                   ContactId, Contact.Name, Contact.Email,
                   Contact.Phone, Contact.Title,
                   CreatedDate, LastModifiedDate
            FROM Case
            WHERE Id = :caseId
            LIMIT 1
        ];
        return new CaseDetailWrapper(c);
    }

    // ─── Open Cases for Same Account ─────────────────────────────────────────

    @AuraEnabled(cacheable=true)
    public static List<CaseWrapper> getRelatedCases(Id accountId, Id excludeCaseId) {
        List<Case> cases = [
            SELECT Id, CaseNumber, Subject, Status, Priority,
                   OwnerId, Owner.Name, AccountId, Account.Name,
                   ContactId, Contact.Name, CreatedDate
            FROM Case
            WHERE AccountId = :accountId
              AND Id != :excludeCaseId
              AND IsClosed = false
            ORDER BY CreatedDate DESC
            LIMIT 10
        ];
        List<CaseWrapper> result = new List<CaseWrapper>();
        for (Case c : cases) {
            result.add(new CaseWrapper(c));
        }
        return result;
    }

    // ─── Actions ─────────────────────────────────────────────────────────────

    @AuraEnabled
    public static void escalateCase(Id caseId) {
        Case c = new Case(Id = caseId, Priority = 'High', Status = 'Escalated');
        update c;
    }

    @AuraEnabled
    public static void increasePriority(Id caseId) {
        Case c = [SELECT Id, Priority FROM Case WHERE Id = :caseId LIMIT 1];
        if (c.Priority == 'Low') {
            c.Priority = 'Medium';
        } else if (c.Priority == 'Medium') {
            c.Priority = 'High';
        }
        update c;
    }

    @AuraEnabled
    public static void reassignCase(Id caseId, Id newOwnerId) {
        update new Case(Id = caseId, OwnerId = newOwnerId);
    }

    // ─── Wrappers ────────────────────────────────────────────────────────────

    public class CaseWrapper {
        @AuraEnabled public String  id           { get; set; }
        @AuraEnabled public String  caseNumber   { get; set; }
        @AuraEnabled public String  subject      { get; set; }
        @AuraEnabled public String  status       { get; set; }
        @AuraEnabled public String  priority     { get; set; }
        @AuraEnabled public String  ownerName    { get; set; }
        @AuraEnabled public String  ownerId      { get; set; }
        @AuraEnabled public String  accountId    { get; set; }
        @AuraEnabled public String  accountName  { get; set; }
        @AuraEnabled public String  contactId    { get; set; }
        @AuraEnabled public String  contactName  { get; set; }
        @AuraEnabled public DateTime createdDate { get; set; }
        @AuraEnabled public Long    elapsedHours { get; set; }

        public CaseWrapper(Case c) {
            this.id          = c.Id;
            this.caseNumber  = c.CaseNumber;
            this.subject     = c.Subject;
            this.status      = c.Status;
            this.priority    = c.Priority;
            this.ownerName   = c.Owner != null  ? c.Owner.Name    : '';
            this.ownerId     = c.OwnerId;
            this.accountId   = c.AccountId;
            this.accountName = c.Account != null ? c.Account.Name : '';
            this.contactId   = c.ContactId;
            this.contactName = c.Contact != null ? c.Contact.Name : '';
            this.createdDate = c.CreatedDate;
            this.elapsedHours = c.CreatedDate != null
                ? (DateTime.now().getTime() - c.CreatedDate.getTime()) / 3600000
                : 0;
        }
    }

    public class CaseDetailWrapper {
        @AuraEnabled public String   id               { get; set; }
        @AuraEnabled public String   caseNumber       { get; set; }
        @AuraEnabled public String   subject          { get; set; }
        @AuraEnabled public String   status           { get; set; }
        @AuraEnabled public String   priority         { get; set; }
        @AuraEnabled public String   description      { get; set; }
        @AuraEnabled public String   ownerName        { get; set; }
        @AuraEnabled public String   ownerId          { get; set; }
        @AuraEnabled public String   accountId        { get; set; }
        @AuraEnabled public String   accountName      { get; set; }
        @AuraEnabled public String   accountIndustry  { get; set; }
        @AuraEnabled public String   accountPhone     { get; set; }
        @AuraEnabled public String   accountWebsite   { get; set; }
        @AuraEnabled public String   contactId        { get; set; }
        @AuraEnabled public String   contactName      { get; set; }
        @AuraEnabled public String   contactEmail     { get; set; }
        @AuraEnabled public String   contactPhone     { get; set; }
        @AuraEnabled public String   contactTitle     { get; set; }
        @AuraEnabled public DateTime createdDate      { get; set; }
        @AuraEnabled public Long     elapsedHours     { get; set; }

        public CaseDetailWrapper(Case c) {
            this.id              = c.Id;
            this.caseNumber      = c.CaseNumber;
            this.subject         = c.Subject;
            this.status          = c.Status;
            this.priority        = c.Priority;
            this.description     = c.Description;
            this.ownerName       = c.Owner    != null ? c.Owner.Name       : '';
            this.ownerId         = c.OwnerId;
            this.accountId       = c.AccountId;
            this.accountName     = c.Account  != null ? c.Account.Name     : '';
            this.accountIndustry = c.Account  != null ? c.Account.Industry : '';
            this.accountPhone    = c.Account  != null ? c.Account.Phone    : '';
            this.accountWebsite  = c.Account  != null ? c.Account.Website  : '';
            this.contactId       = c.ContactId;
            this.contactName     = c.Contact  != null ? c.Contact.Name     : '';
            this.contactEmail    = c.Contact  != null ? c.Contact.Email    : '';
            this.contactPhone    = c.Contact  != null ? c.Contact.Phone    : '';
            this.contactTitle    = c.Contact  != null ? c.Contact.Title    : '';
            this.createdDate     = c.CreatedDate;
            this.elapsedHours    = c.CreatedDate != null
                ? (DateTime.now().getTime() - c.CreatedDate.getTime()) / 3600000
                : 0;
        }
    }

    public class StatusCount {
        @AuraEnabled public String  status { get; set; }
        @AuraEnabled public Integer count  { get; set; }
        public StatusCount(String s, Integer c) { this.status = s; this.count = c; }
    }
}
