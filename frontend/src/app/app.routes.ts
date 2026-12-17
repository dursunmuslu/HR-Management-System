import { inject } from '@angular/core';
import { Router, Routes } from '@angular/router';

import { authGuard } from './core/guards/auth.guard';
import { companyUserGuard } from './core/guards/company-user.guard';
import { defaultRouteGuard } from './core/guards/default-route.guard';
import { managerGuard } from './core/guards/manager.guard';
import { leaderOrManagerGuard } from './core/guards/leader-or-manager.guard';
import { platformOwnerGuard } from './core/guards/platform-owner.guard';

import { MainLayoutComponent } from './layout/main-layout/main-layout.component';
import { ChangePasswordComponent } from './pages/change-password/change-password.component';
import { DashboardComponent } from './pages/dashboard/dashboard.component';
import { EmployeeFormComponent } from './pages/employees/employee-form/employee-form.component';
import { EmployeeListComponent } from './pages/employees/employee-list/employee-list.component';
import { CreateLeaveComponent } from './pages/leaves/create-leave/create-leave.component';
import { LeaveRequestsComponent } from './pages/leaves/leave-requests/leave-requests.component';
import { MyLeavesComponent } from './pages/leaves/my-leaves/my-leaves.component';
import { LoginComponent } from './pages/login/login.component';
import { OrganizationManagementComponent } from './pages/organization/organization-management/organization-management.component';
import { PlatformDashboardComponent } from './pages/platform/platform-dashboard/platform-dashboard.component';

import { QuizListComponent } from './pages/quiz/quiz-list.component';
import { ShiftScheduleComponent } from './pages/shift/shift-schedule.component';
import { AnnouncementsComponent } from './pages/announcements/announcements.component';
import { CompanySettingsComponent } from './pages/company-settings/company-settings.component';
import { TimesheetsComponent } from './pages/timesheets/timesheets.component';
import { MyBreaksComponent } from './pages/breaks/my-breaks/my-breaks.component';
import { TeamBreaksComponent } from './pages/breaks/team-breaks/team-breaks.component';
import { MyDevelopmentComponent } from './pages/performance/my-development/my-development.component';
import { TeamCoachingComponent } from './pages/performance/team-coaching/team-coaching.component';

export const routes: Routes = [
  {
    path: 'login',
    component: LoginComponent
  },
  {
    path: 'change-password',
    component: ChangePasswordComponent,
    canActivate: [authGuard]
  },
  {
    path: '',
    component: MainLayoutComponent,
    canActivate: [authGuard],
    children: [
      {
        path: 'platform',
        component: PlatformDashboardComponent,
        canActivate: [platformOwnerGuard]
      },
      {
        path: 'dashboard',
        component: DashboardComponent,
        canActivate: [companyUserGuard]
      },
      {
        path: 'announcements',
        component: AnnouncementsComponent,
        canActivate: [companyUserGuard]
      },
      {
        path: 'quizzes',
        component: QuizListComponent,
        canActivate: [companyUserGuard]
      },
      {
        path: 'shifts',
        component: ShiftScheduleComponent,
        canActivate: [companyUserGuard]
      },
      {
        path: 'timesheets',
        component: TimesheetsComponent,
        canActivate: [companyUserGuard]
      },
      {
        path: 'breaks',
        component: MyBreaksComponent,
        canActivate: [companyUserGuard],
        title: 'Mola Takibim'
      },
      {
        path: 'team-breaks',
        component: TeamBreaksComponent,
        canActivate: [leaderOrManagerGuard],
        title: 'Ekip Mola Monitörü'
      },
      {
        path: 'development',
        component: MyDevelopmentComponent,
        canActivate: [companyUserGuard],
        title: 'Gelişim ve Hedeflerim'
      },
      {
        path: 'team-performance',
        component: TeamCoachingComponent,
        canActivate: [leaderOrManagerGuard],
        title: 'Ekip Performansı'
      },
      {
        path: 'leaves/my',
        component: MyLeavesComponent,
        canActivate: [companyUserGuard]
      },
      {
        path: 'leaves/create',
        component: CreateLeaveComponent,
        canActivate: [companyUserGuard]
      },
      {
        path: 'leave-requests',
        component: LeaveRequestsComponent,
        canActivate: [managerGuard]
      },
      {
        path: 'organization',
        component: OrganizationManagementComponent,
        canActivate: [managerGuard]
      },
      {
        path: 'employees',
        component: EmployeeListComponent,
        canActivate: [managerGuard]
      },
      {
        path: 'employees/create',
        component: EmployeeFormComponent,
        canActivate: [managerGuard]
      },
      {
        path: 'company-settings',
        component: CompanySettingsComponent,
        canActivate: [managerGuard]
      },
      {
        path: '',
        pathMatch: 'full',
        component: DashboardComponent,
        canActivate: [defaultRouteGuard]
      }
    ]
  },
  {
    path: '**',
    component: DashboardComponent,
    canActivate: [defaultRouteGuard]
  }
];
