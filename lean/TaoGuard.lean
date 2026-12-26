import Std

set_option autoImplicit false

namespace TaoGuard

/-- Fixed-point denominator shared with the SDK. Nat division rounds down. -/
def scale : Nat := 1_000_000_000

def normalizeWeights (weights : List Nat) : List Nat :=
  weights.map (fun w => w * scale / weights.sum)

def clip (weight cap : Nat) : Nat := min weight cap

def miner (incentive dividend total : Nat) : Nat := total * incentive / (incentive + dividend)
def validator (incentive dividend total : Nat) : Nat := total * dividend / (incentive + dividend)
def dust (incentive dividend total : Nat) : Nat :=
  total - miner incentive dividend total - validator incentive dividend total

/-- Lean defines division by zero on Nat to be zero, matching the SDK's explicit guard. -/
theorem emission_no_overpay (i d t : Nat) : miner i d t + validator i d t ≤ t := by
  by_cases h : i + d = 0
  · simp [miner, validator, h]
  · unfold miner validator
    calc
      t * i / (i + d) + t * d / (i + d) ≤ (t * i + t * d) / (i + d) :=
        Nat.div_add_div_le_add_div
      _ = t := by rw [← Nat.mul_add, Nat.mul_div_cancel _ (by omega)]

theorem emission_conservation (i d t : Nat) : miner i d t + validator i d t + dust i d t = t := by
  have h := emission_no_overpay i d t
  unfold dust
  omega

theorem clip_upper_bound (weight cap : Nat) : clip weight cap ≤ cap := Nat.min_le_right ..

theorem clip_nonneg (weight cap : Nat) : 0 ≤ clip weight cap := Nat.zero_le _

theorem zero_emission_zero_payout (i d t : Nat) (h : t = 0) :
    miner i d t = 0 ∧ validator i d t = 0 := by simp [h, miner, validator]

/-- Sum of the stake backing a proposed cap or higher in a normalized column.
    Each pair is (normalized weight, stake). -/
def stakeAtCap (rows : List (Nat × Nat)) (cap : Nat) : Nat :=
  match rows with
  | [] => 0
  | (weight, stake) :: rest => (if cap ≤ weight then stake else 0) + stakeAtCap rest cap

/-- Raising a proposed cap cannot increase the supporting stake. -/
theorem stake_cap_monotonic (rows : List (Nat × Nat)) (lo hi : Nat) (h : lo ≤ hi) :
    stakeAtCap rows hi ≤ stakeAtCap rows lo := by
  induction rows with
  | nil => simp [stakeAtCap]
  | cons row rest ih =>
    rcases row with ⟨w, s⟩
    by_cases high : hi ≤ w
    · simp [stakeAtCap, high, Nat.le_trans h high, ih]
    · by_cases low : lo ≤ w <;> simp only [stakeAtCap, high, low, if_false, if_true] <;> omega

/-- Exact inclusive cross-product comparison; no rounding of the stake threshold. -/
def meetsKappa (support total num den : Nat) : Bool := decide (total * num ≤ support * den)

/-- Scan a descending-by-weight column, with zero-stake rows already removed. -/
def capScan (rows : List (Nat × Nat)) (support total num den : Nat) : Nat :=
  match rows with
  | [] => 0
  | (weight, stake) :: rest =>
      if meetsKappa (support + stake) total num den then weight
      else capScan rest (support + stake) total num den

def meanScore (column : List (Nat × Nat)) (total : Nat) : Nat :=
  (column.map (fun (w, s) => w * s)).sum / total

theorem kappa_support_monotonic (s₁ s₂ total num den : Nat) (h : s₁ ≤ s₂)
    (h₁ : meetsKappa s₁ total num den = true) : meetsKappa s₂ total num den = true := by
  simp only [meetsKappa, decide_eq_true_eq] at *
  exact Nat.le_trans h₁ (Nat.mul_le_mul_right den h)

theorem clipped_score_no_increase (column : List (Nat × Nat)) (cap total : Nat) :
    meanScore (column.map (fun (w, s) => (clip w cap, s))) total ≤ meanScore column total := by
  unfold meanScore
  apply Nat.div_le_div_right
  induction column with
  | nil => simp
  | cons row rest ih =>
    rcases row with ⟨w, s⟩
    simp only [List.map_cons, List.sum_cons]
    exact Nat.add_le_add (Nat.mul_le_mul_right s (Nat.min_le_left w cap)) ih

end TaoGuard

#print axioms TaoGuard.emission_conservation
#print axioms TaoGuard.emission_no_overpay
#print axioms TaoGuard.clip_upper_bound
#print axioms TaoGuard.clip_nonneg
#print axioms TaoGuard.zero_emission_zero_payout
#print axioms TaoGuard.stake_cap_monotonic
#print axioms TaoGuard.kappa_support_monotonic
#print axioms TaoGuard.clipped_score_no_increase
