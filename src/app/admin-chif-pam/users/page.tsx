"use client";

import React, { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { validateBalance, validatePassword } from '@/lib/validation';
import { AdminUsersService } from '@/services/admin/users';
import { Search, Ban, UserCheck, Wallet, Loader2, ShieldAlert, User, Calendar, MessageSquare, Key, Coins } from 'lucide-react';
import { useAppFeedback } from '@/components/ui/AppFeedbackProvider';

interface UserProfile {
  id: string;
  username: string;
  phone: string;
  balance: number;
  jetons_cp: number;
  is_banned: boolean;
  ban_reason: string | null;
  created_at: string;
  role: 'admin' | 'client';
}

export default function AdminUsers() {
  const { prompt, notify } = useAppFeedback();
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase
      .from('profiles')
      .select('id, username, phone, balance, jetons_cp, is_banned, ban_reason, created_at, role')
      .order('created_at', { ascending: false })
      .limit(100);
      
    setUsers((data as UserProfile[]) || []);
    setLoading(false);
  }, []);

  useEffect(() => { void fetchUsers(); }, [fetchUsers]);

  // --- FONCTION DE RESET (VIA SERVER ACTION) ---
  const handleResetPassword = async (id: string, username: string) => {
    const newPass = await prompt(`Nouveau mot de passe pour @${username || 'cet utilisateur'} :`, '', 'Réinitialiser le mot de passe');
    
    if (!newPass) return;
    const passwordCheck = validatePassword(newPass);
    if (!passwordCheck.ok) {
      notify(passwordCheck.message || 'Mot de passe invalide.', 'danger');
      return;
    }

    try {
      // Appel sécurisé au serveur
      const result = await AdminUsersService.resetPassword(id, newPass);

      if (result.success) {
        notify(result.message, 'success');
      } else {
        notify("Erreur : " + result.message, 'danger');
      }
    } catch (err) {
      console.error(err);
      notify("Erreur technique lors de la réinitialisation.", 'danger');
    }
  };

  const toggleBan = async (id: string, currentStatus: boolean) => {
    let banReason = null;
    if (!currentStatus) {
      banReason = await prompt("Motif du blocage :", '', 'Bloquer cet utilisateur');
      if (banReason === null) return;
    }

    const result = await AdminUsersService.setBanStatus(id, !currentStatus, banReason);
    if (!result.success) {
      notify('Erreur : ' + result.message, 'danger');
      return;
    }

    await fetchUsers();
  };

  const adjustBalance = async (id: string) => {
    const newBalance = await prompt("Entrez le nouveau solde total (HTG) :", '', 'Modifier le solde');
    if (newBalance !== null) {
      const parsed = Number(newBalance);
      const balanceCheck = validateBalance(parsed);
      if (!balanceCheck.ok) {
        notify(balanceCheck.message || 'Montant invalide.', 'danger');
        return;
      }

      const result = await AdminUsersService.setBalance(id, parsed);
      if (!result.success) {
        notify('Erreur : ' + result.message, 'danger');
        return;
      }

      await fetchUsers();
    }
  };

  const adjustCp = async (id: string) => {
    const raw = await prompt('CP à ajouter (positif) ou retirer (négatif) :', '', 'Ajuster les CP');
    if (raw === null) return;
    const delta = Math.trunc(Number(raw));
    if (!Number.isFinite(delta) || delta === 0) {
      notify('Ajustement CP invalide.', 'danger');
      return;
    }
    const reason = await prompt("Motif de l'ajustement :", '', 'Motif obligatoire');
    if (!reason || reason.trim().length < 3) {
      notify('Motif obligatoire (3 caractères minimum).', 'danger');
      return;
    }
    const result = await AdminUsersService.adjustCp(id, delta, reason);
    if (!result.success) {
      notify('Erreur : ' + result.message, 'danger');
      return;
    }
    notify(result.message, 'success');
    await fetchUsers();
  };

  const filteredUsers = users.filter(u => 
    (u.phone && u.phone.includes(searchTerm)) || 
    (u.username && u.username.toLowerCase().includes(searchTerm.toLowerCase()))
  );

  if (loading) return <div className="p-20 flex justify-center"><Loader2 className="animate-spin text-emerald-500" /></div>;

  return (
    <div className="p-8 space-y-8 max-w-6xl mx-auto text-white italic uppercase font-black">
      {/* ... (Votre Header avec SearchBar) ... */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <h1 className="text-2xl tracking-tighter">Gestion <span className="text-emerald-500">Elite</span></h1>
        <div className="relative w-full md:w-96">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" size={18} />
          <input value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} placeholder="Rechercher..." className="w-full bg-slate-900 border border-white/5 rounded-2xl py-4 pl-12 pr-4 text-[10px] outline-none focus:border-emerald-500 transition-all font-bold" />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filteredUsers.map(user => (
          <div key={user.id} className={`p-6 rounded-[2.5rem] border transition-all duration-500 ${user.is_banned ? 'bg-rose-500/5 border-rose-500/20' : 'bg-slate-900/50 border-white/5 shadow-xl'}`}>
            
            <div className="flex justify-between items-start mb-6">
              <div className="flex items-center gap-3">
                <div className={`w-12 h-12 rounded-2xl flex items-center justify-center text-lg ${user.is_banned ? 'bg-rose-500' : 'bg-emerald-500 text-slate-950'}`}>
                  <User size={24} />
                </div>
                <div>
                  <p className="text-sm tracking-tighter">@{user.username || 'Inconnu'}</p>
                  <p className="text-[10px] text-emerald-500 font-bold">+{user.phone}</p>
                </div>
              </div>
              <div className="flex gap-2">
                {/* BOUTON CLÉ (RESET PASSWORD) */}
                <button 
                  onClick={() => handleResetPassword(user.id, user.username)} 
                  className="p-3 bg-slate-800 rounded-2xl text-amber-500 hover:bg-amber-500 hover:text-slate-950 transition-all active:scale-90"
                  title="Changer mot de passe"
                >
                  <Key size={18} />
                </button>
                
                <button onClick={() => toggleBan(user.id, user.is_banned)} className={`p-3 rounded-2xl transition-all active:scale-90 ${user.is_banned ? 'bg-emerald-500/10 text-emerald-500' : 'bg-rose-500/10 text-rose-500'}`}>
                  {user.is_banned ? <UserCheck size={20} /> : <Ban size={20} />}
                </button>
              </div>
            </div>

            {/* ... (Reste de l'affichage utilisateur) ... */}
            <div className="space-y-3 mb-6">
              <div className="flex items-center gap-2 text-[9px] text-slate-500">
                <Calendar size={12} />
                <span>Inscrit le : {new Date(user.created_at).toLocaleDateString()}</span>
              </div>
              
              <div className="bg-slate-950/50 p-4 rounded-2xl border border-white/5 flex justify-between items-center">
                <div>
                  <p className="text-[8px] text-slate-500 mb-1">Portefeuille</p>
                  <p className="text-lg text-emerald-500">{user.balance?.toLocaleString()} HTG</p>
                  <p className="text-[10px] text-amber-300">{user.jetons_cp?.toLocaleString() ?? 0} CP</p>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => adjustCp(user.id)} className="p-3 bg-slate-800 rounded-xl text-amber-300 hover:bg-amber-400 hover:text-slate-950 transition-all" title="Ajuster les CP">
                    <Coins size={18} />
                  </button>
                  <button onClick={() => adjustBalance(user.id)} className="p-3 bg-slate-800 rounded-xl text-emerald-500 hover:bg-emerald-500 hover:text-slate-950 transition-all">
                    <Wallet size={18} />
                  </button>
                </div>
              </div>
            </div>

            {user.is_banned && (
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-rose-500">
                  <ShieldAlert size={14} />
                  <span className="text-[9px] tracking-widest font-black">COMPTE SUSPENDU</span>
                </div>
                {user.ban_reason && (
                  <div className="bg-rose-500/10 p-3 rounded-xl border border-rose-500/20 flex gap-2 items-start">
                    <MessageSquare size={12} className="text-rose-500 shrink-0 mt-0.5" />
                    <p className="text-[8px] italic lowercase font-bold text-rose-200">"{user.ban_reason}"</p>
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
