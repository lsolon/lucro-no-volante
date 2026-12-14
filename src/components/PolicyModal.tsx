import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Shield, FileText } from 'lucide-react';

interface PolicyModalProps {
  isOpen: boolean;
  onClose: () => void;
  type: 'terms' | 'privacy';
}

export function PolicyModal({ isOpen, onClose, type }: PolicyModalProps) {
  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-6 bg-black/50 backdrop-blur-sm">
          <motion.div 
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            className="bg-white p-8 rounded-3xl max-w-2xl w-full max-h-[80vh] overflow-y-auto text-slate-800 shadow-2xl"
          >
            <div className="flex justify-between items-center mb-6 border-b border-slate-100 pb-4">
              <h2 className="text-2xl font-black flex items-center gap-3 text-blue-900">
                {type === 'terms' ? <FileText className="text-blue-600" /> : <Shield className="text-blue-600" />}
                {type === 'terms' ? 'Termos de Uso' : 'Política de Privacidade (LGPD)'}
              </h2>
              <button onClick={onClose} className="p-2 bg-slate-100 rounded-full hover:bg-slate-200 text-slate-500">
                <X size={20} />
              </button>
            </div>
            
            <div className="border-t-4 border-blue-600 pt-6">
              {type === 'privacy' ? (
                <div className="space-y-4 text-slate-600 text-sm leading-relaxed">
                  <p><strong>1. Quem cuida dos seus dados</strong></p>
                  <p>Atualizada em 13 de dezembro de 2026. O LucroNoVolante é mantido pela App Routine Tech, controladora dos dados conforme a LGPD (Lei nº 13.709/2018). Contato de privacidade: <strong>contato@approutinetech.com.br</strong>.</p>

                  <p><strong>2. O que coletamos</strong></p>
                  <p>Do login com Google: nome e e-mail. Do uso do app: os ganhos, despesas, quilometragem, metas, manutenções, observações e fotos de comprovantes que você registrar, além da data do último acesso e da quantidade de acessos. Do aceite: faixa de idade, data, versão e, para menores de 18 anos, nome e e-mail do responsável.</p>

                  <p><strong>3. Localização</strong></p>
                  <p>É opcional e só é lida quando você toca para obtê-la. As coordenadas ficam salvas no lançamento e são enviadas ao serviço de mapas Yandex para desenhar a miniatura do mapa. O Mapa de Combustível também consulta provedores de mapas (OpenStreetMap e Esri). Não fazemos rastreamento em segundo plano.</p>

                  <p><strong>4. Para que usamos</strong></p>
                  <p>Para prestar o serviço que você pediu, controlar o teste grátis e a assinatura, dar suporte e cumprir obrigações legais. Não vendemos seus dados e não os usamos para treinar inteligência artificial. E-mails de novidades só com a sua autorização, que pode ser retirada a qualquer momento.</p>

                  <p><strong>5. Empresas que recebem dados</strong></p>
                  <p>Google (Firebase, Google Cloud e, se você aceitar, Google Analytics), Mercado Pago e Hotmart (pagamentos), Yandex, OpenStreetMap e Esri (mapas), unpkg (arquivos do mapa) e, se você usar a integração, Google AppSheet. Algumas processam dados fora do Brasil.</p>

                  <p><strong>6. Estatísticas e armazenamento no aparelho</strong></p>
                  <p>O Google Analytics só é carregado se você aceitar. O app guarda no seu aparelho o que é necessário para funcionar, como a sessão de login e uma cópia dos lançamentos para uso sem internet.</p>

                  <p><strong>7. Seus direitos</strong></p>
                  <p>Em Ajustes você pode baixar seus dados, mudar as escolhas e excluir a conta. Também pode pedir acesso, correção ou exclusão por <strong>contato@approutinetech.com.br</strong>. Depois da exclusão mantemos o registro do aceite, o registro do teste grátis (para evitar repetição) e os registros de pagamento, pelo tempo que a lei exigir.</p>

                  <p><strong>8. Segurança e incidentes</strong></p>
                  <p>O acesso aos dados é restrito à sua conta. Nenhum sistema é totalmente imune: se houver um incidente com risco relevante, avisaremos você e a Autoridade Nacional de Proteção de Dados (ANPD).</p>
                </div>
              ) : (
                <div className="space-y-4 text-slate-600 text-sm leading-relaxed">
                  <p><strong>1. Aceitação dos Termos</strong></p>
                  <p>Atualizados em 13 de dezembro de 2026. Para usar o app é preciso aceitar estes Termos e a Política de Privacidade. Menores de 18 anos só podem usar com autorização do responsável.</p>

                  <p><strong>2. Planos e Valores</strong></p>
                  <p>O teste grátis dura 30 dias. Depois dele há o plano anual de R$ 97,00 pelo Mercado Pago ou os planos mensal e anual pela Hotmart, com os valores exibidos no checkout.</p>

                  <p><strong>3. Renovação e Cancelamento</strong></p>
                  <p>O pagamento pelo Mercado Pago é único e não renova sozinho. As assinaturas pela Hotmart <strong>renovam automaticamente</strong> a cada mês ou ano até serem canceladas, o que pode ser feito na própria Hotmart ou pelo suporte, sem multa. O acesso continua até o fim do período já pago.</p>

                  <p><strong>4. Arrependimento em 7 dias e Reembolso</strong></p>
                  <p>Você pode desistir em até 7 dias corridos após a contratação, com reembolso integral (art. 49 do Código de Defesa do Consumidor). Peça por <strong>contato@approutinetech.com.br</strong> ou, nas compras pela Hotmart, também pela plataforma.</p>

                  <p><strong>5. O que o app é</strong></p>
                  <p>Ferramenta de organização e cálculo financeiro pessoal. Os resultados dependem do que você registra. Não é consultoria contábil, fiscal ou tributária, não promete ganhos e pode ficar indisponível para manutenção ou por falhas de terceiros.</p>

                  <p><strong>6. Denúncia e direitos autorais</strong></p>
                  <p>Para denunciar conteúdo ou uso indevido de obra protegida, escreva para <strong>contato@approutinetech.com.br</strong> informando o que é e onde está.</p>

                  <p><strong>7. Contato</strong></p>
                  <p>Suporte, dúvidas e cancelamentos: <strong>contato@approutinetech.com.br</strong> (App Routine Tech).</p>
                </div>
              )}
            </div>
            
            <button 
              onClick={onClose}
              className="w-full mt-8 bg-blue-600 text-white rounded-xl py-3 font-bold hover:bg-blue-700 transition-colors shadow-lg shadow-blue-200"
            >
              Fechar
            </button>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
