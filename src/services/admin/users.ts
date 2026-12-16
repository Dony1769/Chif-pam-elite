import {
  adminResetPassword,
  adminSetUserBalance,
  adminSetUserBanStatus,
  adminAdjustUserCp,
} from '@/app/actions/adminActions';

export const AdminUsersService = {
  resetPassword: adminResetPassword,
  setBanStatus: adminSetUserBanStatus,
  setBalance: adminSetUserBalance,
  adjustCp: adminAdjustUserCp,
};