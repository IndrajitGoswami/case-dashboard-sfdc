@isTest
private class CaseDashboardControllerTest {

    @TestSetup
    static void makeData() {
        Account acc = new Account(Name = 'Test Account', Industry = 'Technology', Phone = '555-1234');
        insert acc;

        Contact con = new Contact(FirstName = 'John', LastName = 'Doe', AccountId = acc.Id,
                                  Email = 'john.doe@test.com', Phone = '555-9999', Title = 'Manager');
        insert con;

        List<Case> cases = new List<Case>{
            new Case(Subject = 'Login Issue',    Status = 'New',      Priority = 'High',
                     AccountId = acc.Id, ContactId = con.Id, Description = 'Cannot login'),
            new Case(Subject = 'Billing Error',  Status = 'Working',  Priority = 'Medium',
                     AccountId = acc.Id, ContactId = con.Id, Description = 'Billing wrong'),
            new Case(Subject = 'Feature Request',Status = 'New',      Priority = 'Low',
                     AccountId = acc.Id, ContactId = con.Id, Description = 'New feature'),
            new Case(Subject = 'Crash on iOS',   Status = 'Escalated',Priority = 'High',
                     AccountId = acc.Id, ContactId = con.Id, Description = 'App crashes')
        };
        insert cases;
    }

    @isTest
    static void testGetCases_noFilters() {
        Test.startTest();
        List<CaseDashboardController.CaseWrapper> result =
            CaseDashboardController.getCases(null, null, null);
        Test.stopTest();
        System.assert(result.size() >= 4, 'Expected at least 4 cases');
        System.assertNotEquals(null, result[0].caseNumber, 'CaseNumber should not be null');
        System.assertNotEquals(null, result[0].elapsedHours, 'ElapsedHours should not be null');
    }

    @isTest
    static void testGetCases_statusFilter() {
        Test.startTest();
        List<CaseDashboardController.CaseWrapper> result =
            CaseDashboardController.getCases('New', null, null);
        Test.stopTest();
        for (CaseDashboardController.CaseWrapper w : result) {
            System.assertEquals('New', w.status, 'All results should have status New');
        }
    }

    @isTest
    static void testGetCases_priorityFilter() {
        Test.startTest();
        List<CaseDashboardController.CaseWrapper> result =
            CaseDashboardController.getCases(null, 'High', null);
        Test.stopTest();
        for (CaseDashboardController.CaseWrapper w : result) {
            System.assertEquals('High', w.priority, 'All results should have priority High');
        }
    }

    @isTest
    static void testGetCases_searchTerm() {
        Test.startTest();
        List<CaseDashboardController.CaseWrapper> result =
            CaseDashboardController.getCases(null, null, 'Login');
        Test.stopTest();
        System.assertEquals(1, result.size(), 'Should match exactly 1 case');
        System.assert(result[0].subject.contains('Login'), 'Subject should contain Login');
    }

    @isTest
    static void testGetCaseStats() {
        Test.startTest();
        List<CaseDashboardController.StatusCount> stats =
            CaseDashboardController.getCaseStats();
        Test.stopTest();
        System.assert(!stats.isEmpty(), 'Stats should not be empty');
        for (CaseDashboardController.StatusCount sc : stats) {
            System.assertNotEquals(null, sc.status, 'Status should not be null');
            System.assert(sc.count > 0, 'Count should be > 0');
        }
    }

    @isTest
    static void testGetCaseDetail() {
        Case c = [SELECT Id FROM Case WHERE Subject = 'Login Issue' LIMIT 1];
        Test.startTest();
        CaseDashboardController.CaseDetailWrapper detail =
            CaseDashboardController.getCaseDetail(c.Id);
        Test.stopTest();
        System.assertNotEquals(null, detail, 'Detail should not be null');
        System.assertEquals('Login Issue', detail.subject, 'Subject mismatch');
        System.assertEquals('New', detail.status, 'Status mismatch');
        System.assertEquals('Test Account', detail.accountName, 'Account name mismatch');
        System.assertEquals('john.doe@test.com', detail.contactEmail, 'Contact email mismatch');
    }

    @isTest
    static void testGetRelatedCases() {
        Account acc = [SELECT Id FROM Account WHERE Name = 'Test Account' LIMIT 1];
        Case c = [SELECT Id FROM Case WHERE Subject = 'Login Issue' LIMIT 1];
        Test.startTest();
        List<CaseDashboardController.CaseWrapper> related =
            CaseDashboardController.getRelatedCases(acc.Id, c.Id);
        Test.stopTest();
        System.assert(related.size() > 0, 'Should have related cases');
        for (CaseDashboardController.CaseWrapper w : related) {
            System.assertNotEquals(c.Id, w.id, 'Excluded case should not appear');
        }
    }

    @isTest
    static void testEscalateCase() {
        Case c = [SELECT Id FROM Case WHERE Subject = 'Billing Error' LIMIT 1];
        Test.startTest();
        CaseDashboardController.escalateCase(c.Id);
        Test.stopTest();
        Case updated = [SELECT Status, Priority FROM Case WHERE Id = :c.Id];
        System.assertEquals('Escalated', updated.Status, 'Status should be Escalated');
        System.assertEquals('High', updated.Priority, 'Priority should be High');
    }

    @isTest
    static void testIncreasePriority_LowToMedium() {
        Case c = [SELECT Id FROM Case WHERE Subject = 'Feature Request' LIMIT 1];
        Test.startTest();
        CaseDashboardController.increasePriority(c.Id);
        Test.stopTest();
        Case updated = [SELECT Priority FROM Case WHERE Id = :c.Id];
        System.assertEquals('Medium', updated.Priority, 'Low should become Medium');
    }

    @isTest
    static void testIncreasePriority_MediumToHigh() {
        Case c = [SELECT Id FROM Case WHERE Subject = 'Billing Error' LIMIT 1];
        Test.startTest();
        CaseDashboardController.increasePriority(c.Id);
        Test.stopTest();
        Case updated = [SELECT Priority FROM Case WHERE Id = :c.Id];
        System.assertEquals('High', updated.Priority, 'Medium should become High');
    }

    @isTest
    static void testReassignCase() {
        Case c = [SELECT Id FROM Case WHERE Subject = 'Login Issue' LIMIT 1];
        User u = [SELECT Id FROM User WHERE IsActive = true AND Profile.Name != 'System Administrator'
                  LIMIT 1];
        Test.startTest();
        CaseDashboardController.reassignCase(c.Id, u.Id);
        Test.stopTest();
        Case updated = [SELECT OwnerId FROM Case WHERE Id = :c.Id];
        System.assertEquals(u.Id, updated.OwnerId, 'Owner should be reassigned');
    }
}
