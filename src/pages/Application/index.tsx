import {
  AppstoreOutlined,
  DashboardOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { PageContainer, ProCard, ProLayout } from '@ant-design/pro-components';
import { history, useLocation, useModel, useParams } from '@umijs/max';
import { Avatar, Button, Drawer, Empty, Grid, Result, Spin } from 'antd';
import React, { useEffect, useRef, useState } from 'react';
import rehabLogo from '@/assets/rehab.svg';
import { AvatarDropdown } from '@/components/RightContent/AvatarDropdown';
import {
  type ApplicationContext,
  getApplication,
  menuItemRoute,
  moduleRoute,
  navigationRoute,
  safeApplicationPath,
} from '@/services/rehab/apps';
import { type RehabUser, statusOf } from '@/services/rehab/auth';
import { localRoute } from '@/services/rehab/session';
import defaultSettings from '../../../config/defaultSettings';
import ApplicationBody from './ApplicationBody';
import ApplicationNavigation from './ApplicationNavigation';
import navigationStyles from './ApplicationNavigation.module.css';
import ChargeCatalog from './ChargeCatalog';
import ChargeInvoice from './ChargeCatalog/ChargeInvoice';
import OrderCatalog from './ChargeCatalog/OrderCatalog';
import SchemeList from './ChargeCatalog/SchemeList';
import CompanyList from './CompanyList';
import DepartmentList from './DepartmentList';
import DoctorWorkstation from './DoctorWorkstation';
import EmployeeList from './EmployeeList';
import EquipmentCatalog from './EquipmentCatalog';
import InspectionPlans from './EquipmentCatalog/InspectionPlans';
import InspectionRecords from './EquipmentCatalog/InspectionRecords';
import EquipmentTypeList from './EquipmentCatalog/TypeList';
import MedicalDepartments from './MedicalDepartments';
import MedicalStaff from './MedicalStaff';
import MedicalTemplates from './MedicalTemplates';
import CategoryDirectory from './MedicalTemplates/CategoryDirectory';
import {
  departmentPair,
  landingItem,
  navigationEntries,
  rosterPair,
  selectedEntry,
  templatePair,
} from './navigation';
import PatientIntake from './PatientIntake';
import {
  intakeNavigation,
  intakeTab,
  intakeTitle,
} from './PatientIntake/navigation';
import PatientRegistration from './PatientRegistration';
import PatientVisits from './PatientVisits';
import { viewForTarget } from './Personnel/service';
import RoleList from './RoleList';
import RosterHub from './RosterHub';
import RosterPlans from './RosterPlans';
import RosterSlots from './RosterSlots';
import ScaleBank from './ScaleBank';
import StaffProjects from './StaffProjects';
import { summaryFilter, summaryRoute } from './summaryRoute';
import TherapistWorkstation from './TherapistWorkstation';
import TherapyCatalog from './TherapyCatalog';
import TherapyTeams from './TherapyTeams';
import TreatmentBooking from './TreatmentBooking';
import TreatmentDispatch from './TreatmentDispatch';
import TreatmentResources from './TreatmentResources';
import UserList from './UserList';
import useDirectoryViewport from './useDirectoryViewport';
import WorkstationSummary from './WorkstationSummary';

const AssessmentWorkstation = React.lazy(
  () => import('./AssessmentWorkstation'),
);
const Personnel = React.lazy(() => import('./Personnel'));

function Application({ appName, user }: { appName: string; user: RehabUser }) {
  const { moduleName, itemId } = useParams<{
    moduleName?: string;
    itemId?: string;
  }>();
  const location = useLocation();
  const fromOrder = (location.state as { orderItem?: unknown } | null)
    ?.orderItem;
  const screens = Grid.useBreakpoint();
  const search = new URLSearchParams(location.search);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const fromSummary = appName === 'rehab' ? search.get('handoff') : null;
  const initial = summaryFilter(fromSummary);
  const queueKey = fromSummary
    ? `${itemId}:${location.key || location.search}`
    : itemId;
  const nodeKey = search.get('node');
  const rosterDay = search.get('day') || '';
  const [data, setData] = useState<ApplicationContext>();
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<'403' | '500'>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const refresh = () => setAttempt((value) => value + 1);
    window.addEventListener('rehab:permissions-updated', refresh);
    return () =>
      window.removeEventListener('rehab:permissions-updated', refresh);
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setData(undefined);
    setFailure(undefined);
    getApplication(appName)
      .then((result) => {
        if (active)
          setData(
            appName === 'rehab'
              ? { ...result, modules: result.modules.map(intakeNavigation) }
              : result,
          );
      })
      .catch((error) => {
        if (!active) return;
        if (statusOf(error) === 401)
          window.dispatchEvent(new Event('rehab:session-expired'));
        else setFailure(statusOf(error) === 403 ? '403' : '500');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [appName, attempt]);

  useEffect(() => {
    if (!data?.supported || itemId) return;
    const module = moduleName
      ? data.modules.find((module) => module.name === moduleName)
      : data.modules[0];
    const firstItem = module ? landingItem(module) : undefined;
    if (module && firstItem)
      history.replace(navigationRoute(appName, module.name, firstItem));
  }, [data, appName, moduleName, itemId]);

  const selected = data?.modules.find((module) => module.name === moduleName);
  const selectedItem = selected?.items?.find((item) => item.id === itemId);
  const intake = appName === 'rehab' ? intakeTab(selectedItem) : undefined;
  const personnelView =
    appName === 'rehab' &&
    selectedItem?.target?.type === 'Console' &&
    selectedItem.id === 'personnel'
      ? 'all'
      : appName === 'rehab' && selectedItem?.target?.type === 'DocType'
        ? viewForTarget(selectedItem.target.name)
        : undefined;
  const templates = appName === 'rehab' ? templatePair(selected) : undefined;
  const oldCategory = !!templates && templates.categories.id === itemId;
  const roster = rosterPair(selected);
  const units = appName === 'rehab' ? departmentPair(selected) : undefined;
  const unifiedDepartment =
    units && (units.org.id === itemId || units.medical.id === itemId);
  const unifiedRoster =
    roster && (roster.plan.id === itemId || roster.slot.id === itemId);
  const selectedNavigation =
    intake && selected
      ? navigationEntries(selected).find(({ item }) => intakeTab(item))
      : selectedEntry(selected, personnelView ? 'personnel' : itemId, nodeKey);
  const handoff = location.state as { encounterKey?: unknown } | null;
  const encounterKey =
    typeof handoff?.encounterKey === 'string'
      ? handoff.encounterKey
      : undefined;
  const deniedModule = Boolean(moduleName && data && !selected);
  const deniedItem = Boolean(itemId && selected && !selectedItem);
  const routeFor = (target: string): string | undefined => {
    for (const module of data?.modules || []) {
      const item = module.items.find((entry) => entry.target?.name === target);
      if (item) return menuItemRoute(appName, module.name, item.id);
    }
    return undefined;
  };
  const workstationRoute = routeFor('Rehab Doctor Workstation');
  const intakeBookingRoute = routeFor('Rehab Treatment Task');
  const bookingTarget = (
    location.state as {
      intakeBooking?: { patient: string; company: string; workbench?: boolean };
    } | null
  )?.intakeBooking;
  const staffLinks = () =>
    Object.fromEntries(
      (data?.modules ?? []).flatMap((module) =>
        module.items.flatMap((item) =>
          [
            'Rehab Staff Project Scope',
            'Rehab Therapy Team',
            'Rehab Staff Roster Plan',
            'Rehab Staff Roster Slot',
          ].includes(item.target?.name || '')
            ? [[item.title, menuItemRoute(appName, module.name, item.id)]]
            : [],
        ),
      ),
    );
  const pageTitle = oldCategory
    ? '病历模板管理'
    : selectedItem?.target?.name === 'Rehab Resource'
      ? '治疗资源管理'
      : unifiedDepartment
        ? '科室管理'
        : unifiedRoster
          ? '排班管理'
          : intake
            ? intakeTitle
            : personnelView
              ? '人员管理'
              : selectedItem?.title ||
                selected?.title ||
                data?.app.title ||
                '应用';
  const back = (
    <Button
      aria-label="返回应用桌面"
      title="返回应用桌面"
      icon={<AppstoreOutlined />}
      onClick={() => history.push('/apps')}
    >
      {screens.md ? '返回应用桌面' : null}
    </Button>
  );
  const chargeQueue =
    appName === 'rehab' &&
    selectedItem?.target?.type === 'DocType' &&
    selectedItem.target.name === 'Sales Invoice';
  const dispatchQueue =
    appName === 'rehab' &&
    selectedItem?.target?.type === 'DocType' &&
    selectedItem.target.name === 'Rehab Team Dispatch Item';
  const therapistQueue =
    appName === 'rehab' &&
    selectedItem?.target?.type === 'Page' &&
    selectedItem.target.name === 'rehab-treatment-workstation';
  const assessmentQueue =
    appName === 'rehab' &&
    selectedItem?.target?.type === 'Page' &&
    selectedItem.target.name === 'rehab-assessments';
  const doctorQueue =
    appName === 'rehab' &&
    selectedItem?.target?.type === 'Report' &&
    selectedItem.target.name === 'Rehab Doctor Workstation';
  const bookingQueue =
    appName === 'rehab' &&
    selectedItem?.target?.type === 'DocType' &&
    selectedItem.target.name === 'Rehab Treatment Task';
  const fullHeight =
    (!!intake ||
      chargeQueue ||
      doctorQueue ||
      bookingQueue ||
      therapistQueue ||
      assessmentQueue ||
      dispatchQueue) &&
    !loading &&
    !failure &&
    !deniedModule &&
    !deniedItem;
  const directory = useDirectoryViewport(
    !fullHeight && !!selectedItem && !loading && !failure,
    itemId,
  );
  const focusAfterSelection = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!focusAfterSelection.current) return;
    focusAfterSelection.current = false;
    heading.current?.focus({ preventScroll: true });
  }, [location.key]);
  return (
    <ProLayout
      {...defaultSettings}
      className={navigationStyles.shell}
      title={data?.app.title || '应用'}
      logo={safeApplicationPath(data?.app.logo) || rehabLogo}
      layout="mix"
      splitMenus={false}
      siderWidth={216}
      menu={{ locale: false, defaultOpenAll: false }}
      menuRender={data?.modules.length ? undefined : false}
      location={{ pathname: localRoute(location.pathname) }}
      route={{
        routes: (data?.modules || []).map((module) => ({
          path: moduleRoute(appName, module.name),
          name: module.title,
        })),
      }}
      menuContentRender={(props) => (
        <ApplicationNavigation
          modules={data?.modules || []}
          appName={appName}
          userId={user.userid}
          moduleName={moduleName}
          itemId={selectedNavigation?.item.id ?? itemId}
          nodeKey={selectedNavigation?.item.key ?? nodeKey}
          collapsed={Boolean(props.collapsed && !props.isMobile)}
          onNavigate={() => {
            focusAfterSelection.current = Boolean(
              props.collapsed && !props.isMobile,
            );
            if (props.isMobile) props.onCollapse?.(true);
          }}
        />
      )}
      onMenuHeaderClick={() => history.push('/apps')}
      actionsRender={() => [
        appName === 'rehab' && data?.supported && selectedItem ? (
          <Button
            key="summary"
            type="text"
            aria-label="岗位概览"
            title="岗位概览"
            icon={<DashboardOutlined />}
            onClick={() => setSummaryOpen(true)}
          >
            {screens.md ? '岗位概览' : null}
          </Button>
        ) : null,
        <React.Fragment key="apps">{back}</React.Fragment>,
        !screens.md ? (
          <AvatarDropdown key="account">
            <Button
              type="text"
              aria-label="账号菜单"
              title="账号菜单"
              icon={
                <Avatar size={24} src={user.avatar} icon={<UserOutlined />} />
              }
            />
          </AvatarDropdown>
        ) : null,
      ]}
      avatarProps={
        screens.md
          ? {
              src: user.avatar,
              icon: <UserOutlined />,
              title: user.name,
              render: (_, dom) => <AvatarDropdown>{dom}</AvatarDropdown>,
            }
          : false
      }
      pageTitleRender={() => `${pageTitle} - 工作台`}
      style={{ minHeight: '100vh' }}
    >
      <PageContainer
        className={
          fullHeight
            ? navigationStyles.queuePage
            : navigationStyles.directoryPage
        }
        pageHeaderRender={fullHeight ? false : undefined}
        title={
          <h1
            ref={heading}
            tabIndex={-1}
            style={{ margin: 0, font: 'inherit' }}
          >
            {pageTitle}
          </h1>
        }
        subTitle={
          selectedItem
            ? [
                selected?.title,
                ...(selectedNavigation?.parents.map((parent) => parent.title) ||
                  []),
              ].join(' / ')
            : undefined
        }
        breadcrumbRender={false}
        loading={
          loading ? { spinning: true, description: '正在读取应用模块' } : false
        }
      >
        <ApplicationBody
          appName={appName}
          ref={directory}
          className={
            fullHeight ? navigationStyles.transparent : navigationStyles.content
          }
        >
          {!loading &&
            (failure || deniedModule || deniedItem ? (
              <Result
                status={failure || '403'}
                title={
                  failure === '500'
                    ? '暂时无法读取应用模块'
                    : deniedModule
                      ? '当前账号无法访问该模块'
                      : deniedItem
                        ? '当前账号无法访问该菜单'
                        : '当前账号无法访问该应用'
                }
                subTitle={
                  failure === '500'
                    ? '请检查网络后重试。'
                    : '请联系管理员核对授权。'
                }
                extra={
                  failure === '500' ? (
                    <Button
                      type="primary"
                      onClick={() => setAttempt((value) => value + 1)}
                    >
                      重试
                    </Button>
                  ) : (
                    back
                  )
                }
              />
            ) : personnelView ? (
              <React.Suspense fallback={<Spin />}>
                <Personnel
                  key={selectedItem?.id}
                  initialView={personnelView}
                  projectRoute={routeFor('Rehab Staff Project Scope')}
                  teamRoute={routeFor('Rehab Therapy Team')}
                  rosterRoute={routeFor('Rehab Staff Roster Slot')}
                  renderDirectory={(source, keyword, actions) => {
                    if (source === 'user')
                      return (
                        <UserList
                          initialKeyword={keyword}
                          personnelActions={actions}
                        />
                      );
                    if (source === 'employee')
                      return (
                        <EmployeeList
                          initialKeyword={keyword}
                          userRoute={routeFor('User')}
                          practitionerRoute={routeFor(
                            'Healthcare Practitioner',
                          )}
                        />
                      );
                    return (
                      <MedicalStaff
                        initialKeyword={keyword}
                        links={staffLinks()}
                      />
                    );
                  }}
                />
              </React.Suspense>
            ) : chargeQueue && selectedItem ? (
              <ChargeInvoice
                key={queueKey}
                initialSettlement={initial.settlement}
              />
            ) : selectedItem?.target?.type === 'Report' &&
              selectedItem.target.name === 'Rehab Doctor Workstation' ? (
              <DoctorWorkstation
                key={`${appName}:${queueKey}:${encounterKey ?? ''}`}
                initialEncounter={encounterKey}
                initialPicker={initial.picker}
              />
            ) : appName === 'rehab' &&
              selectedItem?.target?.type === 'Page' &&
              selectedItem.target.name === 'rehab-assessments' ? (
              <React.Suspense fallback={<Spin />}>
                <AssessmentWorkstation key={queueKey} />
              </React.Suspense>
            ) : appName === 'rehab' &&
              selectedItem?.target?.type === 'Page' &&
              selectedItem.target.name === 'rehab-assessment-library' ? (
              <ScaleBank key={`${appName}:${selectedItem.id}`} />
            ) : appName === 'rehab' &&
              selectedItem?.target?.type === 'Page' &&
              (selectedItem.target.name === 'rehab-medical-templates' ||
                oldCategory) ? (
              <MedicalTemplates
                initialCategories={oldCategory}
                key={`${appName}:${selectedItem.id}`}
              />
            ) : appName === 'rehab' &&
              selectedItem?.target?.type === 'Page' &&
              selectedItem.target.name ===
                'rehab-medical-template-categories' ? (
              <CategoryDirectory key={`${appName}:${selectedItem.id}`} />
            ) : (selectedItem?.target?.type === 'Report' &&
                selectedItem.target.name === 'Rehab Equipment Catalog') ||
              (selectedItem?.target?.type === 'Page' &&
                selectedItem.target.name === 'rehab-equipment') ? (
              <EquipmentCatalog
                key={`${appName}:${selectedItem.id}:${search.get('device') || ''}`}
                device={search.get('device') || undefined}
              />
            ) : selectedItem?.target?.type === 'DocType' &&
              selectedItem.target.name === 'Rehab Equipment Type' ? (
              <EquipmentTypeList key={`${appName}:${selectedItem.id}`} />
            ) : selectedItem?.target?.type === 'DocType' &&
              selectedItem.target.name === 'Rehab Equipment Plan' ? (
              <InspectionPlans key={`${appName}:${selectedItem.id}`} />
            ) : selectedItem?.target?.type === 'DocType' &&
              selectedItem.target.name === 'Rehab Equipment Inspection' ? (
              <InspectionRecords key={`${appName}:${selectedItem.id}`} />
            ) : selectedItem?.target?.type === 'Report' &&
              selectedItem.target.name === 'Rehab Charge Catalog' ? (
              <ChargeCatalog
                key={`${appName}:${selectedItem.id}`}
                orderRoute={routeFor('Rehab Order Item')}
                therapyRoute={routeFor('Therapy Type')}
              />
            ) : intake && selected && selectedItem ? (
              <PatientIntake
                key={queueKey}
                initialKind={initial.kind}
                initialTab={intake}
                onBooking={
                  intakeBookingRoute
                    ? (target) =>
                        history.push(intakeBookingRoute, {
                          intakeBooking: target,
                        })
                    : undefined
                }
                visits={selected.items.some(
                  (item) => intakeTab(item) === 'visits',
                )}
                profiles={selected.items.some(
                  (item) => intakeTab(item) === 'profiles',
                )}
                onOpenWorkstation={
                  workstationRoute
                    ? (key) =>
                        history.push(workstationRoute, { encounterKey: key })
                    : undefined
                }
              />
            ) : (selectedItem?.target?.type === 'Report' &&
                selectedItem.target.name === 'Rehab Patient Visits') ||
              (selectedItem?.target?.type === 'DocType' &&
                ['Patient Encounter', 'Inpatient Record'].includes(
                  selectedItem.target.name,
                )) ? (
              <PatientVisits
                key={`${appName}:${selectedItem.id}`}
                initialKind={
                  selectedItem.target.name === 'Inpatient Record'
                    ? 'inpatient'
                    : 'all'
                }
              />
            ) : (selectedItem?.target?.type === 'DocType' &&
                selectedItem.target.name === 'Patient') ||
              (selectedItem?.target?.type === 'Report' &&
                selectedItem.target.name === 'Rehab Patient Registration') ? (
              <PatientRegistration key={`${appName}:${selectedItem.id}`} />
            ) : selectedItem?.target?.type === 'DocType' &&
              selectedItem.target.name === 'Rehab Team Dispatch Item' ? (
              <TreatmentDispatch
                key={queueKey + location.search}
                initialTeam={search.get('team')?.slice(0, 140)}
                initialView={initial.view}
                bookingRoute={routeFor('Rehab Treatment Task')}
              />
            ) : appName === 'rehab' &&
              selectedItem?.target?.type === 'DocType' &&
              selectedItem.target.name === 'Rehab Treatment Task' ? (
              <TreatmentBooking
                showRecords={
                  (!!bookingTarget && !bookingTarget.workbench) ||
                  search.get('records') === '1'
                }
                intake={bookingTarget}
                key={`${appName}:${queueKey}:${location.search}`}
                workstationRoute={routeFor('rehab-treatment-workstation')}
                initialOrder={
                  new URLSearchParams(location.search).get('order') || undefined
                }
                initialDate={
                  new URLSearchParams(location.search).get('date') || undefined
                }
              />
            ) : appName === 'rehab' &&
              selectedItem?.target?.type === 'Page' &&
              selectedItem.target.name === 'rehab-treatment-workstation' ? (
              <TherapistWorkstation
                key={`${appName}:${queueKey}:${location.search}`}
                initialTab={initial.tab}
                initialTask={
                  new URLSearchParams(location.search).get('task') || undefined
                }
                initialDate={
                  new URLSearchParams(location.search).get('date') || undefined
                }
              />
            ) : appName === 'rehab' &&
              selectedItem?.target?.type === 'DocType' &&
              selectedItem.target.name === 'Rehab Resource' ? (
              <TreatmentResources
                key={`${appName}:${selectedItem.id}`}
                equipmentRoute={
                  routeFor('Rehab Equipment Catalog') ||
                  routeFor('rehab-equipment')
                }
              />
            ) : unifiedRoster ? (
              <RosterHub
                key={queueKey + location.search}
                initial={
                  selectedItem?.target?.name === 'Rehab Staff Roster Slot'
                    ? 'details'
                    : 'week'
                }
                day={
                  /^\d{4}-\d{2}-\d{2}$/.test(rosterDay) ? rosterDay : undefined
                }
                keyword={search.get('keyword')?.slice(0, 120)}
                links={{
                  roster_details: routeFor('Rehab Staff Roster Slot'),
                  qualifications: routeFor('Rehab Staff Project Scope'),
                  bookings: routeFor('Rehab Treatment Task'),
                  tasks: routeFor('rehab-treatment-workstation'),
                }}
              />
            ) : selectedItem?.target?.type === 'DocType' &&
              selectedItem.target.name === 'Rehab Staff Roster Slot' ? (
              <RosterSlots
                key={`${appName}:${selectedItem.id}:${location.search}`}
                initialDay={
                  /^\d{4}-\d{2}-\d{2}$/.test(rosterDay) ? rosterDay : undefined
                }
                initialKeyword={search.get('keyword')?.slice(0, 120)}
              />
            ) : selectedItem?.target?.type === 'DocType' &&
              selectedItem.target.name === 'Rehab Staff Roster Plan' ? (
              <RosterPlans
                key={queueKey}
                links={{
                  roster_details: routeFor('Rehab Staff Roster Slot'),
                  qualifications: routeFor('Rehab Staff Project Scope'),
                  bookings: routeFor('Rehab Treatment Task'),
                  tasks: routeFor('rehab-treatment-workstation'),
                }}
              />
            ) : selectedItem?.target?.type === 'DocType' &&
              selectedItem.target.name === 'Rehab Therapy Team' ? (
              <TherapyTeams
                key={`${appName}:${selectedItem.id}`}
                links={{
                  dispatch: routeFor('Rehab Team Dispatch Item'),
                  plans: routeFor('Rehab Staff Roster Plan'),
                  shifts: routeFor('Rehab Staff Roster Slot'),
                  booking: routeFor('Rehab Treatment Task'),
                  projects: routeFor('Rehab Staff Project Scope'),
                }}
              />
            ) : selectedItem?.target?.type === 'DocType' &&
              selectedItem.target.name === 'Rehab Staff Project Scope' ? (
              <StaffProjects key={`${appName}:${selectedItem.id}`} />
            ) : selectedItem?.target?.type === 'DocType' &&
              selectedItem.target.name === 'Therapy Type' ? (
              <TherapyCatalog
                routes={{
                  staff: routeFor('Rehab Staff Project Scope'),
                  teams: routeFor('Rehab Therapy Team'),
                  plans: routeFor('Rehab Staff Roster Plan'),
                  shifts: routeFor('Rehab Staff Roster Slot'),
                  charges: routeFor('Rehab Charge Catalog'),
                  orders: routeFor('Rehab Order Item'),
                  resources: routeFor('Rehab Resource'),
                }}
                key={`${appName}:${selectedItem.id}`}
                initialOrderItem={
                  typeof fromOrder === 'string' && fromOrder.length <= 140
                    ? fromOrder
                    : undefined
                }
              />
            ) : selectedItem?.target?.type === 'DocType' &&
              selectedItem.target.name === 'Rehab Order Item' ? (
              <OrderCatalog
                key={`${appName}:${selectedItem.id}`}
                therapyRoute={routeFor('Therapy Type')}
              />
            ) : selectedItem?.target?.type === 'DocType' &&
              selectedItem.target.name === 'Rehab Charge Scheme' ? (
              <SchemeList key={`${appName}:${selectedItem.id}`} />
            ) : selectedItem?.target?.type === 'DocType' &&
              selectedItem.target.name === 'User' ? (
              <UserList key={`${appName}:${selectedItem.id}`} />
            ) : selectedItem?.target?.type === 'DocType' &&
              selectedItem.target.name === 'Role' ? (
              <RoleList key={`${appName}:${selectedItem.id}`} />
            ) : selectedItem?.target?.type === 'DocType' &&
              selectedItem.target.name === 'Company' ? (
              <CompanyList key={`${appName}:${selectedItem.id}`} />
            ) : selectedItem?.target?.type === 'DocType' &&
              selectedItem.target.name === 'Rehab Employee Directory' ? (
              <EmployeeList
                key={`${appName}:${selectedItem.id}`}
                userRoute={routeFor('User')}
                practitionerRoute={routeFor('Healthcare Practitioner')}
              />
            ) : selectedItem?.target?.type === 'DocType' &&
              selectedItem.target.name === 'Healthcare Practitioner' ? (
              <MedicalStaff
                key={`${appName}:${selectedItem.id}`}
                links={staffLinks()}
              />
            ) : unifiedDepartment ? (
              <DepartmentList key="rehab-units" unified />
            ) : selectedItem?.target?.type === 'DocType' &&
              selectedItem.target.name === 'Medical Department' ? (
              <MedicalDepartments key={`${appName}:${selectedItem.id}`} />
            ) : selectedItem?.target?.type === 'DocType' &&
              selectedItem.target.name === 'Department' ? (
              <DepartmentList key={`${appName}:${selectedItem.id}`} />
            ) : (
              <ProCard
                variant="outlined"
                style={{ maxWidth: 760, marginInline: 'auto' }}
              >
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description={
                    !data?.supported
                      ? '该应用的新前端暂未开发'
                      : !data.modules.length
                        ? '当前账号没有可用模块，请联系管理员。'
                        : selectedItem
                          ? '菜单内容暂未开发'
                          : '当前模块暂无可用菜单'
                  }
                >
                  <Button
                    onClick={() => history.push('/apps')}
                    icon={<AppstoreOutlined />}
                  >
                    返回应用桌面
                  </Button>
                </Empty>
              </ProCard>
            ))}
        </ApplicationBody>
      </PageContainer>
      <Drawer
        open={summaryOpen}
        title="岗位概览"
        size="min(680px, 100vw)"
        destroyOnHidden
        onClose={() => setSummaryOpen(false)}
      >
        {summaryOpen && (
          <WorkstationSummary
            variant="drawer"
            onOpen={(id, key) => {
              const route = summaryRoute(id, key);
              if (route) {
                setSummaryOpen(false);
                history.push(route);
              }
            }}
          />
        )}
      </Drawer>
    </ProLayout>
  );
}

export default function ApplicationPage() {
  const { appName = '' } = useParams<{ appName: string }>();
  const { initialState } = useModel('@@initialState');
  const user = initialState?.currentUser;
  if (!user) return null;
  return (
    <Application
      key={`${user.userid}:${appName}`}
      appName={appName}
      user={user}
    />
  );
}
